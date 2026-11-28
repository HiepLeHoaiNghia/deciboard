import { createContext, useContext, useEffect } from 'react';

/** How the compare view tells the board that it is open, so the board may narrow its sidebar meanwhile. Outside a board it does nothing. */
export const CompareWideContext = createContext<(wide: boolean) => void>(() => undefined);

/** While `active`, the board gives the stage the room of its "wide page" preset; the person's own width is untouched and comes back. */
export function useWideStageWhile(active: boolean): void {
  const setWide = useContext(CompareWideContext);
  useEffect(() => {
    if (!active) return undefined;
    setWide(true);
    return () => setWide(false);
  }, [active, setWide]);
}
