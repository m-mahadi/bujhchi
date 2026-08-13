import { useEffect } from "react";

type PushTarget = {
  targetTable: string;
  targetId: string;
  type: string;
};

type TargetHandler = (target: PushTarget) => void;

let pendingTarget: PushTarget | null = null;
let targetHandler: TargetHandler | null = null;
let responseListenerStarted = false;

function targetFromData(data: unknown): PushTarget | null {
  if (!data || typeof data !== "object") return null;
  const value = data as Record<string, unknown>;
  const targetTable = typeof value.target_table === "string" ? value.target_table : null;
  const targetId = typeof value.target_id === "string" ? value.target_id : null;
  const type = typeof value.type === "string" ? value.type : null;
  return targetTable && targetId && type ? { targetTable, targetId, type } : null;
}

function queueTarget(target: PushTarget | null): void {
  if (!target) return;
  pendingTarget = target;
  deliverPendingTarget();
}

function deliverPendingTarget(): void {
  if (!pendingTarget || !targetHandler) return;
  const target = pendingTarget;
  pendingTarget = null;
  try {
    targetHandler(target);
  } catch {
    // ponytail: notification navigation is best-effort; retain it until a navigator is ready
    pendingTarget = target;
  }
}

/** Enables foreground presentation without making push setup a startup dependency. */
export async function configurePushNotifications(): Promise<void> {
  try {
    const Notifications = await import("expo-notifications");
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // ponytail: push is optional; unsupported builds must still open normally
  }
}

async function startResponseListener(): Promise<void> {
  if (responseListenerStarted) return;
  responseListenerStarted = true;
  try {
    const Notifications = await import("expo-notifications");
    Notifications.addNotificationResponseReceivedListener((response) => {
      queueTarget(targetFromData(response.notification.request.content.data));
    });
    const response = await Notifications.getLastNotificationResponseAsync();
    queueTarget(response ? targetFromData(response.notification.request.content.data) : null);
  } catch {
    // ponytail: push taps are optional; never interrupt app navigation
  }
}

/** Delivers one pending tap once the active role navigator has mounted. */
export function usePushNotificationTarget(handler: TargetHandler): void {
  useEffect(() => {
    targetHandler = handler;
    void startResponseListener().then(deliverPendingTarget);
    deliverPendingTarget();
    return () => {
      if (targetHandler === handler) targetHandler = null;
    };
  }, [handler]);
}

export function studentPushTarget(target: PushTarget, navigate: (name: "Feedback" | "AssignmentDetail", params: { deliveryId: string }) => void): void {
  if (target.targetTable !== "assignment_deliveries") return;
  navigate(target.type.toLowerCase().includes("feedback") || target.type.toLowerCase().includes("result") ? "Feedback" : "AssignmentDetail", {
    deliveryId: target.targetId,
  });
}

export function teacherPushTarget(target: PushTarget, navigate: (name: "TeacherResults", params: { deliveryId: string }) => void): void {
  if (target.targetTable === "assignment_deliveries") {
    navigate("TeacherResults", { deliveryId: target.targetId });
  }
}
