/**
 * Keyboard + safe area, one rule for the whole app.
 * Android draws edge-to-edge, so the window no longer shrinks when the keyboard opens:
 * we measure the keyboard ourselves and lift the content above it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Keyboard, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height;
}

/** Bottom space to keep free: the keyboard when it is open, otherwise the phone's gesture bar. */
export function useBottomSpace(extra = 0) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return keyboard > 0 ? keyboard + 8 : insets.bottom + extra;
}

/** Wrap a screen: nothing ever hides behind the keyboard or the gesture bar. */
export function KeyboardSafe({ children, style, inset = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; inset?: boolean }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return <View style={[{ flex: 1, paddingBottom: keyboard > 0 ? keyboard : inset ? insets.bottom : 0 }, style]}>{children}</View>;
}
