import React from "react";
import renderer, { act } from "react-test-renderer";
import { useMartiniOptions } from "@/hooks/useMartiniOptions";
import databaseService from "@/services/databaseService";
import { reportError } from "@/utils/log";
jest.mock("@/services/databaseService", () => ({
  __esModule: true,
  default: { getTypes: jest.fn(), getSpirits: jest.fn() },
}));
jest.mock("@/utils/log", () => ({ reportError: jest.fn() }));

let result: ReturnType<typeof useMartiniOptions>;
function Probe() {
  const options = useMartiniOptions();
  React.useEffect(() => {
    result = options;
  });
  return null;
}

const types = jest.mocked(databaseService.getTypes);
const spirits = jest.mocked(databaseService.getSpirits);
let tree: renderer.ReactTestRenderer;
const mount = async () =>
  act(async () => {
    tree = renderer.create(<Probe />);
  });
afterEach(() => {
  act(() => tree.unmount());
  jest.resetAllMocks();
});
it("keeps the earlier failure visible when types arrive later and retries only spirits", async () => {
  let finish!: (data: { name: string; id: number }[]) => void;
  types.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  spirits
    .mockRejectedValueOnce(new Error("504"))
    .mockResolvedValueOnce([{ id: 2, name: "Gin" }]);
  await mount();
  expect(result.optionsError).toMatch(/spirits/);
  const dry = [{ id: 1, name: "Dry" }];
  await act(async () => finish(dry));
  expect(result.types).toEqual(dry);
  expect(result.optionsError).toMatch(/spirits/);
  await act(async () => result.retryLoadOptions());
  expect(types).toHaveBeenCalledTimes(1);
  expect(result.types).toEqual(dry);
  expect(result.spirits[0].name).toBe("Gin");
  expect(result.optionsError).toBeNull();
});
it("keeps a partially recovered list and offers another retry", async () => {
  types.mockRejectedValue(new Error("504"));
  spirits
    .mockRejectedValueOnce(new Error("504"))
    .mockResolvedValueOnce([{ id: 2, name: "Gin" }]);
  await mount();
  expect(result.optionsError).toMatch(/spirits and Martini types/);
  await act(async () => result.retryLoadOptions());
  expect(result.optionsError).toBe("We couldn't load Martini types.");
  await act(async () => result.retryLoadOptions());
  expect(result.spirits[0].name).toBe("Gin");
  expect(spirits).toHaveBeenCalledTimes(2);
  expect(reportError).toHaveBeenCalledTimes(4);
});
