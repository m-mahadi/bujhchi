import { useEffect, useState } from "react";
import type { StyleProp, TextStyle } from "react-native";

import { Muted } from "./ui";

type Props = {
  phrases: readonly string[];
  active?: boolean;
  intervalMs?: number;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
};

export function ProgressPhrase({
  phrases,
  active = true,
  intervalMs = 1600,
  style,
  numberOfLines,
}: Props) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
    if (!active || phrases.length <= 1) {
      return;
    }

    const interval = setInterval(() => {
      setIndex((current) => current + 1);
    }, intervalMs);

    return () => clearInterval(interval);
  }, [active, intervalMs, phrases]);

  if (phrases.length === 0) {
    return null;
  }

  return (
    <Muted style={style} numberOfLines={numberOfLines}>
      {phrases[index % phrases.length]}
    </Muted>
  );
}
