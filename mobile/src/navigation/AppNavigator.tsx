import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { AmbientBackground } from '../components/AmbientBackground';
import { BiometricLockOverlay } from '../components/BiometricLockOverlay';
import { BrandLoader } from '../components/BrandLoader';
import { useAuth } from '../context/AuthContext';
import { useMobileFeatures } from '../context/MobileFeaturesContext';
import { useTheme } from '../context/ThemeContext';
import { LoginScreen } from '../screens/LoginScreen';
import { MarketsScreen } from '../screens/MarketsScreen';
import { Gradients, Radii } from '../theme/tokens';
import type { AuthStackParamList, HubStackParamList, MainTabParamList } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const HubStack = createNativeStackNavigator<HubStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

// Chargement paresseux (`getComponent`) : seuls LoginScreen et MarketsScreen sont évalués au boot.
const HubNavigator: React.FC = () => (
  <HubStack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
    <HubStack.Screen
      name="HubHome"
      getComponent={() => require('../screens/HubScreen').HubScreen}
    />
    <HubStack.Screen
      name="PortfolioDetail"
      getComponent={() => require('../screens/PortfolioScreen').PortfolioScreen}
    />
    <HubStack.Screen
      name="WalletCards"
      getComponent={() => require('../screens/modules/WalletCardsScreen').WalletCardsScreen}
    />
    <HubStack.Screen
      name="Structurer"
      getComponent={() => require('../screens/modules/StructurerScreen').StructurerScreen}
    />
    <HubStack.Screen
      name="MultiAsset"
      getComponent={() => require('../screens/modules/MultiAssetScreen').MultiAssetScreen}
    />
    <HubStack.Screen
      name="StrategyLab"
      getComponent={() => require('../screens/modules/StrategyLabScreen').StrategyLabScreen}
    />
    <HubStack.Screen
      name="Challenges"
      getComponent={() => require('../screens/modules/ChallengesScreen').ChallengesScreen}
    />
    <HubStack.Screen
      name="Academy"
      getComponent={() => require('../screens/modules/AcademyScreen').AcademyScreen}
    />
    <HubStack.Screen
      name="ArenaDuels"
      getComponent={() => require('../screens/modules/ArenaDuelsScreen').ArenaDuelsScreen}
    />
    <HubStack.Screen
      name="SocialChat"
      getComponent={() => require('../screens/modules/SocialChatScreen').SocialChatScreen}
    />
    <HubStack.Screen
      name="BacktestLab"
      getComponent={() => require('../screens/modules/QuantLabScreen').QuantLabScreen}
    />
    <HubStack.Screen
      name="Fundamentals"
      getComponent={() =>
        require('../screens/modules/FundamentalActuaryScreen').FundamentalActuaryScreen
      }
    />
    <HubStack.Screen
      name="Reclamations"
      getComponent={() => require('../screens/modules/ReclamationsScreen').ReclamationsScreen}
    />
    <HubStack.Screen
      name="AdminMobile"
      getComponent={() => require('../screens/modules/AdminMobileScreen').AdminMobileScreen}
    />
    <HubStack.Screen
      name="ProfileSettings"
      getComponent={() => require('../screens/ProfileScreen').ProfileScreen}
    />
  </HubStack.Navigator>
);

const MainTabs: React.FC = () => {
  const { colors, isDark } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.tabBarBg,
          borderTopColor: colors.borderSubtle,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 86 : 68,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
          paddingTop: 8,
          elevation: isDark ? 0 : 12,
          shadowColor: colors.shadowColor,
          shadowOpacity: isDark ? 0 : 0.06,
          shadowOffset: { width: 0, height: -4 },
          shadowRadius: 12,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarIconStyle: {
          width: 52,
          height: 32,
        },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '700',
          marginTop: 2,
        },
        tabBarIcon: ({ color, focused }) => {
          if (route.name === 'Copilot') {
            return focused ? (
              <LinearGradient colors={[...Gradients.energy]} style={styles.aiPillActive}>
                <Ionicons name="sparkles" size={18} color="#FFFFFF" />
              </LinearGradient>
            ) : (
              <View style={[styles.tabIconWrap, { backgroundColor: colors.violetSoft }]}>
                <Ionicons name="sparkles-outline" size={18} color={colors.accent2} />
              </View>
            );
          }

          const iconMap: Record<
            Exclude<keyof MainTabParamList, 'Copilot'>,
            keyof typeof Ionicons.glyphMap
          > = {
            Markets: focused ? 'home' : 'home-outline',
            Trade: focused ? 'swap-horizontal' : 'swap-horizontal-outline',
            Journal: focused ? 'newspaper' : 'newspaper-outline',
            Hub: focused ? 'apps' : 'apps-outline',
          };

          return (
            <View
              style={[
                styles.tabIconWrap,
                focused && { backgroundColor: colors.accentSoft },
              ]}
            >
              <Ionicons name={iconMap[route.name]} size={20} color={color} />
            </View>
          );
        },
      })}
    >
      <Tab.Screen name="Markets" component={MarketsScreen} options={{ title: 'Accueil' }} />
      <Tab.Screen
        name="Trade"
        getComponent={() => require('../screens/TradeScreen').TradeScreen}
        options={{ title: 'Trader' }}
      />
      <Tab.Screen
        name="Journal"
        getComponent={() => require('../screens/modules/NewspaperScreen').NewspaperScreen}
        options={{ title: 'Journal' }}
      />
      <Tab.Screen
        name="Copilot"
        getComponent={() => require('../screens/modules/CopilotScreen').CopilotScreen}
        options={{ title: 'Chatbot IA' }}
      />
      <Tab.Screen name="Hub" component={HubNavigator} options={{ title: 'Menu' }} />
    </Tab.Navigator>
  );
};

export const AppNavigator: React.FC = () => {
  const { user, token, loading, biometricLocked } = useAuth();
  const { lastShakeToast } = useMobileFeatures();
  const { colors, isDark } = useTheme();

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.surface0,
        card: colors.tabBarBg,
        text: colors.textPrimary,
        border: colors.borderSubtle,
        notification: colors.accent2,
      },
    };
  }, [colors, isDark]);

  if (loading) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.surface0 }]}>
        <AmbientBackground variant="auth" />
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <BrandLoader
          size={78}
          label="MarketSim Quant"
          sublabel="Initialisation de votre espace temps réel..."
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.surface0 }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <NavigationContainer theme={navTheme}>
        {user && token ? (
          <MainTabs />
        ) : (
          <AuthStack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
            <AuthStack.Screen name="Login" component={LoginScreen} />
            <AuthStack.Screen
              name="Register"
              getComponent={() => require('../screens/RegisterScreen').RegisterScreen}
            />
            <AuthStack.Screen
              name="ForgotPassword"
              getComponent={() => require('../screens/ForgotPasswordScreen').ForgotPasswordScreen}
            />
          </AuthStack.Navigator>
        )}
      </NavigationContainer>

      {lastShakeToast ? (
        <View
          style={[
            styles.shakeToast,
            { backgroundColor: colors.surface1, borderColor: colors.warnBorder },
          ]}
          pointerEvents="none"
        >
          <Ionicons name="eye-off" size={15} color={colors.warn} />
          <Text style={[styles.shakeToastTxt, { color: colors.textPrimary }]}>
            {lastShakeToast}
          </Text>
        </View>
      ) : null}

      {user && token && biometricLocked ? <BiometricLockOverlay /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabIconWrap: {
    width: 48,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiPillActive: {
    width: 48,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  splashBadge: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  splashTitle: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  shakeToast: {
    position: 'absolute',
    top: 52,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 10,
  },
  shakeToastTxt: { fontSize: 12, fontWeight: '800' },
});
