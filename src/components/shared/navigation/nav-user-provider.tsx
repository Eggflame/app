"use client";

import { createContext, useContext } from "react";
import type { Auth } from "@/lib/auth";

type NavUser = Auth["$Infer"]["Session"]["user"];

const NavUserContext = createContext<NavUser | null>(null);

export function NavUserProvider({
  user,
  children,
}: {
  user: NavUser;
  children: React.ReactNode;
}) {
  return (
    <NavUserContext.Provider value={user}>{children}</NavUserContext.Provider>
  );
}

export function useNavUser() {
  const user = useContext(NavUserContext);
  if (!user) {
    throw new Error("useNavUser must be used within a NavUserProvider");
  }
  return user;
}
