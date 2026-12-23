import { cookies } from "next/headers";
import { TOAST_COOKIE_NAME } from "@/lib/toast-constants";

export async function setSuccessToast(message = "Saved.") {
  (await cookies()).set({
    name: TOAST_COOKIE_NAME,
    value: message,
    path: "/",
    sameSite: "lax",
    httpOnly: false,
    maxAge: 30
  });
}
