import { useAuth } from '../../contexts/AuthContext';
// src/screens/shared/BulletinDetailScreen.tsx
import React, { useRef } from "react";
import BulletinDiscussion from "../../components/community/BulletinDiscussion";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  RefreshControl,
  Share,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface BulletinDetail {
  id: number;
  title: string;
  content: string;
  category: string;
  target_audience: string;
  display_from: string;
  display_until: string | null;
  is_featured: boolean;
  views: number;
  created_by: number;
  created_at: string;
  user?: {
    first_name: string;
    last_name: string;
  };
}

const getCategoryColor = (category: string) => {
  switch (category?.toLowerCase()) {
    case "academic":
      return colors.primary[500];
    case "event":
      return colors.yellow[500];
    case "announcement":
      return colors.red[500];
    case "policy":
      return colors.primary[600];
    case "memo":
      return colors.navy[600];
    default:
      return colors.gray[500];
  }
};

const getAudienceLabel = (audience: string) => {
  switch (audience) {
    case "all":
      return "All Users";
    case "students":
      return "Students";
    case "faculty":
      return "Faculty";
    case "cwts":
      return "CWTS";
    case "rotc":
      return "ROTC";
    case "lts":
      return "LTS";
    default:
      return audience;
  }
};

const BulletinDetailScreen: React.FC = ({ route, navigation }: any) => {
  const { id, commentId } = route.params || {};
  const { user } = useAuth();
  const scrollRef = useRef<ScrollView>(null);
  const commentsY = useRef(0);
  const queryClient = useQueryClient();

  const {
    data: bulletin,
    isLoading,
    error,
    refetch,
  } = useQuery<BulletinDetail>({
    queryKey: ["bulletin", user?.id, "detail", id],
    queryFn: async () => {
      const response = await api.get(`/bulletin/${id}`);
      return response.data.data;
    },
    enabled: !!id,
    retry: 1,
  });

  const handleShare = async () => {
    if (!bulletin) return;
    try {
      await Share.share({
        title: bulletin.title,
        message: `${bulletin.title}\n\n${bulletin.content}`,
      });
    } catch (error) {
      Alert.alert("Error", "Failed to share");
    }
  };

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading bulletin…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <View style={[styles.stateIconWrap, { backgroundColor: "#FEF2F2" }]}>
          <Ionicons name="alert-circle" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.stateTitle}>Couldn't load bulletin</Text>
        <Text style={styles.stateText}>
          {(error as any)?.response?.data?.message ||
            (error as Error)?.message ||
            "Please try again."}
        </Text>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => refetch()}
          activeOpacity={0.85}
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.primaryButtonText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.85}
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!bulletin) {
    return (
      <View style={styles.centered}>
        <View style={styles.stateIconWrap}>
          <Ionicons name="megaphone-outline" size={36} color={colors.gray[400]} />
        </View>
        <Text style={styles.stateTitle}>Bulletin not found</Text>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const catColor = getCategoryColor(bulletin.category);
  const authorName = `${bulletin.user?.first_name || ""} ${
    bulletin.user?.last_name || ""
  }`.trim();

  return (
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isLoading}
          onRefresh={() => { void refetch(); void queryClient.invalidateQueries({queryKey:["bulletin-discussion",user?.id,Number(id)]}); }}
          tintColor="#FFFFFF"
          colors={[colors.navy[600]]}
        />
      }
    >
      <StatusBar barStyle="light-content" />
      <View style={styles.overscroll} pointerEvents="none" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerChips}>
          <View
            style={[styles.headerChip, { backgroundColor: catColor + "30" }]}
          >
            <Text style={[styles.headerChipText, { color: catColor }]}>
              {bulletin.category?.toUpperCase() || "GENERAL"}
            </Text>
          </View>
          <View style={styles.headerChip}>
            <Ionicons name="people-outline" size={13} color={colors.gold[200]} />
            <Text style={styles.headerChipText}>
              {getAudienceLabel(bulletin.target_audience)}
            </Text>
          </View>
          {bulletin.is_featured && (
            <View style={styles.headerFeaturedChip}>
              <Ionicons name="star" size={13} color={colors.navy[900]} />
              <Text style={styles.headerFeaturedText}>Featured</Text>
            </View>
          )}
        </View>

        <Text style={styles.title}>{bulletin.title}</Text>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="person-outline" size={13} color={colors.gold[200]} />
            <Text style={styles.metaText}>{authorName || "Unknown author"}</Text>
          </View>
          <View style={styles.metaDot} />
          <View style={styles.metaItem}>
            <Ionicons name="calendar-outline" size={13} color={colors.gold[200]} />
            <Text style={styles.metaText}>
              {new Date(bulletin.created_at).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </Text>
          </View>
          <View style={styles.metaDot} />
          <View style={styles.metaItem}>
            <Ionicons name="eye-outline" size={13} color={colors.gold[200]} />
            <Text style={styles.metaText}>{bulletin.views || 0} views</Text>
          </View>
        </View>
      </View>

      {/* Content */}
      <View style={styles.contentCard}>
        <Text style={styles.contentLabel}>Content</Text>
        <Text style={styles.contentText}>{bulletin.content}</Text>
      </View>

      <TouchableOpacity style={styles.commentsButton} accessibilityRole="button" accessibilityLabel="Go to bulletin comments" onPress={() => scrollRef.current?.scrollTo({y:commentsY.current,animated:true})}>
        <Ionicons name="chatbubbles-outline" size={20} color={colors.navy[700]} />
        <Text style={styles.commentsButtonText}>Comments &amp; replies</Text>
      </TouchableOpacity>
      <View onLayout={event => { commentsY.current=event.nativeEvent.layout.y; if (commentId) scrollRef.current?.scrollTo({y: event.nativeEvent.layout.y, animated: false}); }}>
        <BulletinDiscussion key={`${id}-${commentId ?? 'all'}`} id={Number(id)} commentId={commentId ? Number(commentId) : undefined} />
      </View>
      {/* Schedule */}
      {(bulletin.display_from || bulletin.display_until) && (
        <View style={styles.scheduleCard}>
          <View style={styles.scheduleHeader}>
            <View style={styles.scheduleIconWrap}>
              <Ionicons name="calendar-outline" size={18} color={colors.gold[700]} />
            </View>
            <Text style={styles.scheduleTitle}>Display schedule</Text>
          </View>
          {bulletin.display_from && (
            <View style={styles.scheduleRow}>
              <Text style={styles.scheduleLabel}>From</Text>
              <Text style={styles.scheduleValue}>
                {new Date(bulletin.display_from).toLocaleString()}
              </Text>
            </View>
          )}
          {bulletin.display_until && (
            <View style={styles.scheduleRow}>
              <Text style={styles.scheduleLabel}>Until</Text>
              <Text style={styles.scheduleValue}>
                {new Date(bulletin.display_until).toLocaleString()}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.shareButton}
          onPress={handleShare}
          activeOpacity={0.85}
        >
          <Ionicons name="share-outline" size={20} color="#FFFFFF" />
          <Text style={styles.shareButtonText}>Share bulletin</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.gray[50] },
  content: { paddingBottom: spacing.xl },
  overscroll: {
    position: "absolute",
    top: -600,
    left: 0,
    right: 0,
    height: 600,
    backgroundColor: colors.navy[900],
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: colors.gray[50],
    padding: spacing.xl,
  },
  loadingText: {
    ...typography.body,
    color: colors.gray[500],
    marginTop: spacing.md,
  },
  stateIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  stateTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  stateText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
  },
  primaryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.navy[600],
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.lg,
  },
  primaryButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  secondaryButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.sm,
    backgroundColor: colors.gray[100],
  },
  secondaryButtonText: {
    color: colors.gray[700],
    fontWeight: "600",
    fontSize: 15,
  },

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  headerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  headerChipText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 11,
  },
  headerFeaturedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.gold[200],
  },
  headerFeaturedText: {
    ...typography.caption,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 11,
  },
  title: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginTop: spacing.md,
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: {
    ...typography.caption,
    color: colors.gold[200],
    fontSize: 12,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.gold[200],
    opacity: 0.6,
  },

  /* Content */
  contentCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.lg,
    marginTop: -40,
    marginHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  contentLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "700",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },
  contentText: {
    ...typography.body,
    color: colors.gray[700],
    lineHeight: 25,
  },

  /* Schedule */
  scheduleCard: {
    backgroundColor: colors.gold[50],
    borderRadius: 16,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.gold[200],
  },
  scheduleHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  scheduleIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  scheduleTitle: {
    ...typography.bodySmall,
    fontWeight: "700",
    color: colors.gold[700],
    fontSize: 14,
  },
  scheduleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingVertical: 4,
    gap: spacing.sm,
  },
  scheduleLabel: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 12,
    minWidth: 60,
  },
  scheduleValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
    fontSize: 12,
  },

  commentsButton:{marginHorizontal:spacing.lg,marginTop:spacing.md,marginBottom:spacing.md,minHeight:48,flexDirection:"row",alignItems:"center",gap:8},
  commentsButtonText:{fontSize:16,fontWeight:"600",color:colors.navy[700]},

  /* Actions */
  actionsRow: {
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  shareButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: colors.navy[600],
  },
  shareButtonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },
});

export default BulletinDetailScreen;