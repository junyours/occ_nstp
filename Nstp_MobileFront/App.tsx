// App.tsx
import React, { useEffect } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { QueryClient, onlineManager, focusManager } from "@tanstack/react-query";
import { AppState } from 'react-native';
import NetInfo from "@react-native-community/netinfo";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";

import { NotificationProvider } from "./src/contexts/NotificationContext";
import { AuthProvider } from "./src/contexts/AuthContext";
import AppNavigator from "./src/components/navigation/AppNavigator";
import { asyncStoragePersister } from "./src/lib/offline/queryPersister";
import { startSyncEngine, stopSyncEngine } from "./src/lib/offline/sync";
import FaceSyncBridge from "./src/lib/offline/FaceSyncBridge";
import { preloadModel } from "./src/ml/faceEmbedding";
import { colors } from "./src/styles";

// Make react-query aware of real connectivity. Without this it assumes it is always
// online, so offline fetches fail and replace cached data with an error.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((s) =>
    setOnline(!!s.isConnected && s.isInternetReachable !== false),
  ),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30000,
      refetchOnWindowFocus: false,
      gcTime: 1000 * 60 * 60 * 24 * 7, // 7 days (must be >= persist maxAge)
    },
    mutations: {
      retry: 1,
    },
  },
});

export default function App() {
  useEffect(() => {
    focusManager.setFocused(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', state => focusManager.setFocused(state === 'active'));
    startSyncEngine();
    preloadModel(); // warm the TFLite model so the first offline scan is instant
    return () => { listener.remove(); stopSyncEngine(); };
  }, []);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: asyncStoragePersister,
        maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
      }}
    >
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor={colors.primary[50]} />
        <AuthProvider>
          <FaceSyncBridge />
          <NotificationProvider>
          <NavigationContainer>
            <AppNavigator />
          </NavigationContainer>
          </NotificationProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </PersistQueryClientProvider>
  );
}
