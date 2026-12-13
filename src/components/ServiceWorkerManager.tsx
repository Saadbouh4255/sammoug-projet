import { useEffect } from "react";
import { useToast } from "@/contexts/ToastContext";

/**
 * Registers the static-asset service worker and auto-applies updates.
 * Financial/API responses are never cached by the worker.
 */
export function ServiceWorkerManager() {
  const toast = useToast();

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (!("serviceWorker" in navigator)) return;

    let reloading = false;
    let updateTimer: number | null = null;
    const onControllerChange = () => {
      if (reloading) return;
      const active = document.activeElement;
      const editing =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement;
      if (editing) {
        toast.info("تم تجهيز تحديث للتطبيق. أعيدي فتحه لاحقاً لتطبيقه.");
        return;
      }
      reloading = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              toast.info("تم تنزيل تحديث جديد للتطبيق.");
            }
          });
        });
        updateTimer = window.setInterval(() => void registration.update(), 60 * 60 * 1000);
      })
      .catch((error) => {
        console.warn("service worker registration failed", error);
      });

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      if (updateTimer !== null) window.clearInterval(updateTimer);
    };
  }, [toast]);

  return null;
}
