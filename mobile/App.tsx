import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import { MarketProvider } from './src/context/MarketContext';
import { MobileFeaturesProvider } from './src/context/MobileFeaturesContext';
import { ThemeProvider } from './src/context/ThemeContext';
import { AppNavigator } from './src/navigation/AppNavigator';

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <MobileFeaturesProvider>
            <MarketProvider>
              <AppNavigator />
            </MarketProvider>
          </MobileFeaturesProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
