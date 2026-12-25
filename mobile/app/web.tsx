/**
 * A litehubs.com employee page inside the app. The first page of the app run
 * signs the built-in browser in with a one-time code; it then keeps its own
 * session (cookies) like a normal browser.
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { WebView, type WebViewNavigation } from "react-native-webview";
import { OfflineError, useAuth } from "@/lib/auth";
import { COLORS, SITE_URL } from "@/lib/config";
import { Banner, Button } from "@/components/ui";
import { useT } from "@/lib/i18n";

let browserSignedIn = false;

export default function WebPage() {
  const { path, title } = useLocalSearchParams<{ path: string; title?: string }>();
  const { api, orgSlug } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retried = useRef(false);
  const { t } = useT();
  const target = `/${orgSlug}/${String(path ?? "dashboard").replace(/^\//, "")}`;

  const signInBrowser = async () => {
    setError(null);
    try {
      const { code } = await api<{ code: string }>("POST", "auth/handoff");
      browserSignedIn = true;
      setUrl(`${SITE_URL}/api/v1/auth/handoff/${code}?next=${encodeURIComponent(target)}`);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Cette page demande le réseau. Réessayez quand vous êtes connecté.", "This page needs the network. Try again when you are connected.") : cause instanceof Error ? cause.message : String(cause));
    }
  };
  useEffect(() => {
    if (browserSignedIn) setUrl(`${SITE_URL}${target}`);
    else void signInBrowser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // Ended on the sign-in page (browser session expired): sign in again once.
  const onNavigation = (state: WebViewNavigation) => {
    const pathname = state.url.replace(SITE_URL, "").split("?")[0] ?? "";
    if ((pathname === "/login" || pathname.startsWith("/login/")) && !retried.current) {
      retried.current = true;
      browserSignedIn = false;
      void signInBrowser();
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.page }}>
      <Stack.Screen options={{ title: title ? String(title) : "" }} />
      {error ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{error}</Text></Banner>
          <Button title={t("Réessayer", "Try again")} onPress={() => void signInBrowser()} />
        </View>
      ) : url ? (
        <WebView
          source={{ uri: url }}
          onNavigationStateChange={onNavigation}
          // Lets litehubs.com hide its own header inside the app.
          applicationNameForUserAgent="LiteHubsApp/1.0"
          sharedCookiesEnabled
          thirdPartyCookiesEnabled={false}
          domStorageEnabled
          javaScriptEnabled
          pullToRefreshEnabled
          allowsBackForwardNavigationGestures
          startInLoadingState
          renderLoading={() => <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={COLORS.brand} size="large" /></View>}
          renderError={() => (
            <View style={{ padding: 16, gap: 12 }}>
              <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Page indisponible sans réseau.", "Page unavailable without network.")}</Text></Banner>
            </View>
          )}
          originWhitelist={[SITE_URL, "https://*"]}
          setSupportMultipleWindows={false}
        />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={COLORS.brand} size="large" /></View>
      )}
    </View>
  );
}
