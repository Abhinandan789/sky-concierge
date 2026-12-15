import { useMemo } from "react";
import { StyleSheet, View } from "react-native";

/**
 * A quiet star field behind the content. Fixed seed, so the sky does not
 * twinkle between renders. Pointer events pass through.
 */
export function Starfield({ count = 46 }: { count?: number }) {
  const stars = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => ({
        top: `${(index * 67) % 98}%` as const,
        left: `${(index * 41 + 11) % 98}%` as const,
        size: index % 9 === 0 ? 2.5 : index % 3 === 0 ? 1.8 : 1.2,
        opacity: 0.18 + ((index * 17) % 46) / 100,
      })),
    [count],
  );

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {stars.map((star, index) => (
        <View
          key={index}
          style={{
            position: "absolute",
            top: star.top,
            left: star.left,
            width: star.size,
            height: star.size,
            borderRadius: star.size,
            backgroundColor: "#cbd5e1",
            opacity: star.opacity,
          }}
        />
      ))}
    </View>
  );
}
