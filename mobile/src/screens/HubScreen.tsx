import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FadeSlideIn, ScalePressable } from '../components/AnimatedPrimitives';
import { AmbientBackground } from '../components/AmbientBackground';
import { sharePortfolioCard, TraderMatrixBadge } from '../components/TraderMatrixBadge';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import { useMobileFeatures } from '../context/MobileFeaturesContext';
import { useTheme } from '../context/ThemeContext';
import type { HubStackParamList } from '../navigation/types';
import { hapticTap } from '../services/haptics';
import { Radii } from '../theme/tokens';
import { formatCurrency } from '../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'HubHome'>;

interface MenuItem {
  route: keyof HubStackParamList;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  pill?: string;
}

const MENU_GROUPS: Array<{ title: string; items: MenuItem[] }> = [
  {
    title: 'Portefeuille & Outils',
    items: [
      {
        route: 'PortfolioDetail',
        title: 'Mon Portefeuille',
        subtitle: 'Positions actives, ordres en attente, SL/TP & historique',
        icon: 'briefcase',
        tint: '#38BDF8',
      },
      {
        route: 'WalletCards',
        title: 'Cartes Multi-Actifs',
        subtitle: 'Enveloppes cash dédiées & répartition HDSF',
        icon: 'card',
        tint: '#8B5CF6',
      },
      {
        route: 'Structurer',
        title: 'Structurer HDSF',
        subtitle: 'Optimisation de portefeuille GMV · ERC · Min-CVaR',
        icon: 'pie-chart',
        tint: '#0EA5E9',
        pill: 'QUANT',
      },
      {
        route: 'MultiAsset',
        title: 'Marchés Multi-Actifs',
        subtitle: 'Forex + convertisseur, Or, Pétrole & Obligations',
        icon: 'globe',
        tint: '#10B981',
      },
      {
        route: 'StrategyLab',
        title: 'Strategy Lab',
        subtitle: 'Créer et piloter vos bots algorithmiques',
        icon: 'git-network',
        tint: '#A855F7',
        pill: 'BOTS',
      },
      {
        route: 'BacktestLab',
        title: 'Backtesting & Risque',
        subtitle: 'Simulation historique Sharpe, Drawdown & VaR',
        icon: 'flask',
        tint: '#6366F1',
      },
      {
        route: 'Fundamentals',
        title: 'Analyse Fondamentale',
        subtitle: 'Profils sociétés, ratios clés & comparateur',
        icon: 'analytics',
        tint: '#F59E0B',
      },
    ],
  },
  {
    title: 'Compétition & Apprentissage',
    items: [
      {
        route: 'ArenaDuels',
        title: 'Duels 1v1 & Arène',
        subtitle: 'Défis en direct, partage WhatsApp & classement',
        icon: 'trophy',
        tint: '#F59E0B',
        pill: 'LIVE',
      },
      {
        route: 'Challenges',
        title: 'Challenges Jouables',
        subtitle: 'Compétitions de trading bougie par bougie',
        icon: 'flame',
        tint: '#F43F5E',
      },
      {
        route: 'Academy',
        title: 'Académie & Quiz',
        subtitle: '6 modules interactifs & parcours certifiants',
        icon: 'school',
        tint: '#0284C7',
      },
      {
        route: 'SocialChat',
        title: 'Amis & Messagerie',
        subtitle: 'Discussions directes entre traders @pseudo',
        icon: 'people',
        tint: '#10B981',
      },
    ],
  },
  {
    title: 'Compte & Préférences',
    items: [
      {
        route: 'ProfileSettings',
        title: 'Profil, Thème & Sécurité',
        subtitle: 'Mode Clair/Sombre, Biométrie, Secousse discrète & Push',
        icon: 'settings',
        tint: '#64748B',
      },
      {
        route: 'Reclamations',
        title: 'Support & Tickets',
        subtitle: 'Contacter l’équipe MarketSim & suivi',
        icon: 'help-buoy',
        tint: '#0EA5E9',
      },
    ],
  },
];

export const HubScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuth();
  const { summary } = useMarket();
  const { privacyMode, togglePrivacyMode, maskValue } = useMobileFeatures();
  const { colors, isDark, heroGradient, toggleTheme } = useTheme();
  const [qrModalOpen, setQrModalOpen] = useState(false);

  const openModule = (route: keyof HubStackParamList) => {
    void hapticTap();
    navigation.navigate(route);
  };

  const handleSharePerf = () => {
    void hapticTap();
    void sharePortfolioCard({
      pseudo: user?.pseudo || 'trader',
      equity: formatCurrency(summary?.equity ?? 100000),
      pnl: formatCurrency(summary?.unrealizedPnl ?? 0, true),
      positionsCount: summary?.positionsCount ?? 0,
    });
  };

  const initial = (user?.pseudo || user?.email || 'M').charAt(0).toUpperCase();

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]} edges={['top']}>
      <AmbientBackground />
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Header simple et aéré */}
        <View style={styles.header}>
          <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Menu</Text>
          <View style={styles.headerBtns}>
            <Pressable
              style={[
                styles.roundBtn,
                { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
              ]}
              onPress={togglePrivacyMode}
            >
              <Ionicons
                name={privacyMode ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={privacyMode ? colors.warn : colors.textSecondary}
              />
            </Pressable>
            <Pressable
              style={[
                styles.roundBtn,
                { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
              ]}
              onPress={toggleTheme}
            >
              <Ionicons
                name={isDark ? 'sunny-outline' : 'moon-outline'}
                size={18}
                color={isDark ? colors.warn : colors.accent2}
              />
            </Pressable>
          </View>
        </View>

        {/* Carte Profil & Patrimoine compacte */}
        <FadeSlideIn>
          <LinearGradient
            colors={[...heroGradient]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.profileCard}
          >
            <View style={styles.profileTop}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarTxt}>{initial}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pseudoTxt}>@{user?.pseudo || 'trader'}</Text>
                <Text style={styles.emailTxt} numberOfLines={1}>
                  {user?.email}
                </Text>
              </View>
              <Pressable
                style={styles.qrIconBtn}
                onPress={() => {
                  void hapticTap();
                  setQrModalOpen(true);
                }}
              >
                <Ionicons name="qr-code-outline" size={20} color="#FFFFFF" />
              </Pressable>
            </View>

            <View style={styles.profileFoot}>
              <View>
                <Text style={styles.balLbl}>Patrimoine total</Text>
                <Text style={styles.balVal}>
                  {maskValue(formatCurrency(summary?.equity ?? 100000))}
                </Text>
              </View>
              <ScalePressable style={styles.sharePill} onPress={handleSharePerf}>
                <Ionicons name="share-social-outline" size={14} color="#0B1220" />
                <Text style={styles.shareTxt}>Partager</Text>
              </ScalePressable>
            </View>
          </LinearGradient>
        </FadeSlideIn>

        {/* Console Admin si ADMIN */}
        {user?.role === 'ADMIN' ? (
          <FadeSlideIn delay={40}>
            <ScalePressable
              style={[
                styles.adminBanner,
                {
                  backgroundColor: colors.surface1,
                  borderColor: colors.bearBorder,
                },
              ]}
              onPress={() => openModule('AdminMobile')}
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.bearSoft }]}>
                <Ionicons name="shield-checkmark" size={20} color={colors.bear} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                  Console Administrateur
                </Text>
                <Text style={[styles.rowSub, { color: colors.textTertiary }]}>
                  Kick / Ban · Certifications · Support tickets
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </ScalePressable>
          </FadeSlideIn>
        ) : null}

        {/* Listes groupées façon Revolut / iOS Settings */}
        {MENU_GROUPS.map((group, gIdx) => (
          <FadeSlideIn key={group.title} delay={60 + gIdx * 40} style={styles.groupWrap}>
            <Text style={[styles.groupTitle, { color: colors.textTertiary }]}>
              {group.title}
            </Text>
            <View
              style={[
                styles.groupCard,
                {
                  backgroundColor: colors.surface1,
                  borderColor: colors.borderSubtle,
                  shadowColor: colors.shadowColor,
                },
                !isDark && styles.softShadow,
              ]}
            >
              {group.items.map((item, idx) => (
                <React.Fragment key={item.route}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.menuRow,
                      pressed && { backgroundColor: colors.surface2 },
                    ]}
                    onPress={() => openModule(item.route)}
                  >
                    <View style={[styles.rowIcon, { backgroundColor: `${item.tint}1C` }]}>
                      <Ionicons name={item.icon} size={20} color={item.tint} />
                    </View>
                    <View style={styles.rowBody}>
                      <View style={styles.rowTitleLine}>
                        <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                          {item.title}
                        </Text>
                        {item.pill ? (
                          <View style={[styles.pillTag, { backgroundColor: `${item.tint}1E` }]}>
                            <Text style={[styles.pillTxt, { color: item.tint }]}>{item.pill}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[styles.rowSub, { color: colors.textTertiary }]}
                        numberOfLines={1}
                      >
                        {item.subtitle}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </Pressable>
                  {idx < group.items.length - 1 ? (
                    <View style={[styles.sep, { backgroundColor: colors.borderSubtle }]} />
                  ) : null}
                </React.Fragment>
              ))}
            </View>
          </FadeSlideIn>
        ))}
      </ScrollView>

      {/* Modale Trader Pass QR */}
      <Modal
        visible={qrModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setQrModalOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setQrModalOpen(false)}>
          <View
            style={[
              styles.qrModalCard,
              { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={[styles.qrTitle, { color: colors.textPrimary }]}>
              Mon Trader Pass
            </Text>
            <Text style={[styles.qrSub, { color: colors.textTertiary }]}>
              @{user?.pseudo || 'trader'}
            </Text>
            <View style={{ marginVertical: 14 }}>
              <TraderMatrixBadge value={`@${user?.pseudo || 'trader'}`} size={160} />
            </View>
            <ScalePressable
              style={[styles.qrCloseBtn, { backgroundColor: colors.accent }]}
              onPress={() => setQrModalOpen(false)}
            >
              <Text style={styles.qrCloseTxt}>Fermer</Text>
            </ScalePressable>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 34, gap: 18 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  screenTitle: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  headerBtns: { flexDirection: 'row', gap: 8 },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCard: {
    borderRadius: 24,
    padding: 18,
    gap: 16,
  },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTxt: { fontSize: 20, fontWeight: '900', color: '#FFFFFF' },
  pseudoTxt: { fontSize: 16.5, fontWeight: '900', color: '#FFFFFF' },
  emailTxt: { fontSize: 12, color: '#CBD5E1', marginTop: 1 },
  qrIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  balLbl: { fontSize: 11, color: '#93C5FD', fontWeight: '700' },
  balVal: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  sharePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  shareTxt: { fontSize: 12, fontWeight: '800', color: '#0B1220' },
  adminBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
  },
  groupWrap: { gap: 8 },
  groupTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    paddingLeft: 6,
  },
  groupCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  softShadow: {
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 10,
    elevation: 2,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 15,
    paddingVertical: 14,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 2 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rowTitle: { fontSize: 14.5, fontWeight: '800' },
  pillTag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: Radii.pill },
  pillTxt: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4 },
  rowSub: { fontSize: 12 },
  sep: { height: 1, marginLeft: 68 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  qrModalCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
  },
  qrTitle: { fontSize: 18, fontWeight: '900' },
  qrSub: { fontSize: 13, marginTop: 2 },
  qrCloseBtn: {
    marginTop: 8,
    paddingHorizontal: 28,
    paddingVertical: 11,
    borderRadius: Radii.pill,
  },
  qrCloseTxt: { fontSize: 13.5, fontWeight: '800', color: '#FFFFFF' },
});
