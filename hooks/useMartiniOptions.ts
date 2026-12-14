import { useEffect, useState } from "react";
import databaseService from "@/services/databaseService";
import type { NamedOption } from "@/types/types";
import { reportError } from "@/utils/log";

// These shared, cached reads can finish in either order. Leave an in-flight
// read available to other screens when this particular consumer unmounts.
function useOptions(kind: "spirits" | "types") {
  const [items, setItems] = useState<NamedOption[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const request =
      kind === "spirits"
        ? databaseService.getSpirits()
        : databaseService.getTypes();
    void request.then(
      (data) => {
        if (active) setItems(data);
      },
      (error) => {
        if (!active) return;
        setFailed(true);
        reportError(`Error getting ${kind}:`, error);
      }
    );
    return () => {
      active = false;
    };
  }, [kind, attempt]);
  const retry = () => {
    if (!failed) return;
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { items, failed, retry };
}

export function useMartiniOptions() {
  const spirits = useOptions("spirits");
  const types = useOptions("types");
  const missing = [spirits.failed && "spirits", types.failed && "Martini types"]
    .filter(Boolean)
    .join(" and ");
  return {
    spirits: spirits.items,
    types: types.items,
    optionsError: missing ? `We couldn't load ${missing}.` : null,
    retryLoadOptions: () => {
      spirits.retry();
      types.retry();
    },
  };
}
