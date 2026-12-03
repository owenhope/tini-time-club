import * as SecureStore from "expo-secure-store";

export type OnboardingStep = 1 | 2 | 3;
const key = (userId: string) => `ttc.onboarding-progress.v1.${userId}`;

// Only the screen is stored, never draft profile data or terms acceptance.
export async function readOnboardingStep(
  userId: string
): Promise<OnboardingStep | null> {
  const value = await SecureStore.getItemAsync(key(userId));
  return value === "1" ? 1 : value === "2" ? 2 : value === "3" ? 3 : null;
}

export async function saveOnboardingStep(
  userId: string,
  step: OnboardingStep
): Promise<void> {
  await SecureStore.setItemAsync(key(userId), String(step));
}

export async function clearOnboardingStep(userId: string): Promise<void> {
  await SecureStore.deleteItemAsync(key(userId));
}
