import { useWindowDimensions } from "react-native";

/** Phone or tablet, portrait or landscape: one place for the screen sizes. */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const tablet = Math.min(width, height) >= 600;
  return {
    width,
    tablet,
    landscape: width > height,
    /** Content never stretches across a whole tablet. */
    content: { width: "100%" as const, maxWidth: tablet ? 860 : 640, alignSelf: "center" as const },
    /** Tiles per row on the home screen. */
    columns: width >= 1000 ? 4 : width >= 600 ? 3 : 2,
    /** Bottom sheets become centred dialogs on tablets. */
    sheet: tablet ? { maxWidth: 560, width: "100%" as const, alignSelf: "center" as const, borderRadius: 24, marginBottom: 32 } : {},
  };
}
