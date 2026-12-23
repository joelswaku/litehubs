/**
 * Keyboard + safe area, one rule for the whole app.
 * Android draws edge-to-edge, so the window no longer shrinks when the keyboard opens:
 * react-native-keyboard-controller reads the real keyboard size (IME insets)
 * and we lift the content above it.
 */
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function useKeyboardHeight() {
  return useKeyboardState((state) => (state.isVisible ? state.height : 0));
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
