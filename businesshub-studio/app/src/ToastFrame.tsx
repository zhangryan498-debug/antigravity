import type { ReactNode } from "react";
import { Icon } from "./Icon";

// P0-7: error toasts are announced assertively (role="alert") with the alert
// icon; every other toast is a polite status message with the check icon.
export function ToastFrame({ isError, children }: { isError: boolean; children: ReactNode }) {
  return (
    <div className={isError ? "toast toast-error" : "toast"} role={isError ? "alert" : "status"}>
      <span className="toast-icon">
        <Icon name={isError ? "alert" : "check"} size={15} />
      </span>
      {children}
    </div>
  );
}
