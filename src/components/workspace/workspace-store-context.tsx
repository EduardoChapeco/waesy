import { createContext, useContext, type ReactNode } from "react";

const WorkspaceStoreContext = createContext<any>(null);

export function WorkspaceStoreProvider({
  store,
  children,
}: {
  store: any;
  children: ReactNode;
}) {
  return (
    <WorkspaceStoreContext.Provider value={store ?? null}>
      {children}
    </WorkspaceStoreContext.Provider>
  );
}

export function useWorkspaceStore<T = any>(): T | null {
  return useContext(WorkspaceStoreContext) as T | null;
}
