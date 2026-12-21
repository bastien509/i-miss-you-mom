"use client";
import { useSyncExternalStore } from "react";

/** The family page last opened in this browser. Only its address is kept here: the key stays in a cookie that scripts can't read. */
const KEY = "her-page";
const nothing = () => () => {};
const read = () => {
  try {
    const id = localStorage.getItem(KEY);
    return id && /^\w{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
};
export const useLastPage = () => useSyncExternalStore(nothing, read, () => null);
export function keepLastPage(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    // Private browsing: the family still has their link.
  }
}
