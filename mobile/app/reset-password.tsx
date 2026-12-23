/** litehubs.com/reset-password?token=… opened in the app → the in-app reset screen. */
import { Redirect, useLocalSearchParams } from "expo-router";

export default function ResetPasswordLink() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <Redirect href={{ pathname: "/forgot-password", params: token ? { token } : {} }} />;
}
