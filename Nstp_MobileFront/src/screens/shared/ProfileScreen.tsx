// src/screens/shared/ProfileScreen.tsx
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  TextInput,
  Image,
  ActivityIndicator,
  Animated,
  Platform,
  StatusBar,
  Modal,
  KeyboardAvoidingView,
} from "react-native";
import { useAuth } from "../../contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { profilePhotoUrl as resolvePhotoUrl } from "../../utils/profilePhoto";
import { Ionicons } from "@expo/vector-icons";
import { api, studentApi } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface ProfileData {
  id: number;
  student_id: string;
  user: {
    id: number;
    first_name: string;
    last_name: string;
    email: string;
    contact_number: string;
    profile_photo: string | null;
    profile_photo_url: string | null;
  };
  course: string;
  year_level: number;
  section: string;
  nstp_component_selected: string;
  completed_training_hours: number;
  is_eligible_for_completion: boolean;
  completion_status: string;
  gender?: string;
  birth_date?: string;
  address?: string;
}

interface ValidationState {
  email: { valid: boolean; message: string; checking: boolean };
  contact_number: { valid: boolean; message: string; checking: boolean };
}

type IconName = keyof typeof Ionicons.glyphMap;

const API_URL = process.env.EXPO_PUBLIC_API_URL;
const REQUIRED_HOURS = 90;

const getStatusColor = (status: string) => {
  switch (status) {
    case "completed":
      return colors.green[500];
    case "in_progress":
      return colors.primary[500];
    case "deficient":
      return colors.red[500];
    default:
      return colors.yellow[500];
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "completed":
      return "Completed";
    case "in_progress":
      return "In Progress";
    case "deficient":
      return "Deficient";
    default:
      return "Pending";
  }
};

const ProfileScreen: React.FC = ({ navigation }: any) => {
  const { user, logout, updateUser } = useAuth();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    first_name: user?.first_name || "",
    last_name: user?.last_name || "",
    email: user?.email || "",
    contact_number: user?.contact_number || "",
  });
  const [imageLoading, setImageLoading] = useState(true);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [imageCacheBust, setImageCacheBust] = useState(Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [photoSheetVisible, setPhotoSheetVisible] = useState(false);

  const [validation, setValidation] = useState<ValidationState>({
    email: { valid: true, message: "", checking: false },
    contact_number: { valid: true, message: "", checking: false },
  });

  const shakeAnimation = useRef(new Animated.Value(0)).current;
  const emailDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phoneDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isStudent = user?.role === "student";
  const isFaculty = user?.role === "faculty";

  const { data: profile, refetch } = useQuery<ProfileData>({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      const response = await api.get("/student/profile");
      return response.data.data;
    },
    enabled: isStudent,
  });

  /* ---------------- Photo handling ---------------- */
  const handlePickPhoto = async () => {
    try {
      const { status } =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Please allow access to your photos to upload a profile picture.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      await uploadPhoto(asset.uri, asset.mimeType);
    } catch (err) {
      console.error("Pick photo error:", err);
      Alert.alert("Error", "Could not open photo library.");
    }
  };

  const handleTakePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Please allow camera access to take a profile picture.",
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        cameraType: ImagePicker.CameraType.front,
      });

      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      await uploadPhoto(asset.uri, asset.mimeType);
    } catch (err) {
      console.error("Take photo error:", err);
      Alert.alert("Error", "Could not open camera.");
    }
  };

  const uploadPhoto = async (uri: string, mimeType?: string | null) => {
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      const fileName = uri.split("/").pop() || `photo_${Date.now()}.jpg`;
      const type = mimeType || "image/jpeg";

      formData.append("photo", {
        uri,
        name: fileName,
        type,
      } as any);

      const res = await studentApi.uploadProfilePhoto(formData);

      if (res?.success === false) {
        throw new Error(res.message || "Upload failed");
      }

      queryClient.setQueryData<ProfileData>(["profile", user?.id], old => old ? { ...old, user: { ...old.user, ...res.data } } : old);
      setPhotoFailed(false);
      setImageCacheBust(Date.now());
      setImageLoading(true);
      queryClient.invalidateQueries({ queryKey: ["profile"] });

      if (res?.data?.profile_photo_url) {
        updateUser({
          ...(user as any),
          profile_photo: res.data.profile_photo,
          profile_photo_url: res.data.profile_photo_url,
        });
      }

      Alert.alert("Success", "Profile photo updated.");
    } catch (err: any) {
      console.error("Upload photo error:", err);
      Alert.alert(
        "Upload Failed",
        err?.response?.data?.message || err?.message || "Please try again.",
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = () => {
    Alert.alert(
      "Remove Photo",
      "Are you sure you want to remove your profile photo?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            setUploadingPhoto(true);
            try {
              await studentApi.deleteProfilePhoto();
              queryClient.setQueryData<ProfileData>(["profile", user?.id], old => old ? { ...old, user: { ...old.user, profile_photo: null, profile_photo_url: null } } : old);
              setPhotoFailed(false);
              setImageCacheBust(Date.now());
              setImageLoading(true);
              queryClient.invalidateQueries({ queryKey: ["profile"] });
              updateUser({
                ...(user as any),
                profile_photo: null,
                profile_photo_url: null,
              });
              Alert.alert("Success", "Profile photo removed.");
            } catch (err: any) {
              Alert.alert(
                "Error",
                err?.response?.data?.message ||
                  err?.message ||
                  "Failed to remove photo.",
              );
            } finally {
              setUploadingPhoto(false);
            }
          },
        },
      ],
    );
  };

  const handlePhotoMenu = () => setPhotoSheetVisible(true);

  // Close the sheet first, then launch the picker (iOS can't present
  // the picker while a modal is still dismissing).
  const runAfterSheet = (fn: () => void) => {
    setPhotoSheetVisible(false);
    setTimeout(fn, 400);
  };

  /* ---------------- Validation ---------------- */
  const checkEmailUniqueness = async (email: string) => {
    if (!email || email === user?.email) {
      setValidation((prev) => ({
        ...prev,
        email: { valid: true, message: "", checking: false },
      }));
      return;
    }

    setValidation((prev) => ({
      ...prev,
      email: { ...prev.email, checking: true, message: "Checking…" },
    }));

    try {
      const response = await api.post("/check-email", { email });
      if (response.data.success) {
        const isAvailable = response.data.available;
        setValidation((prev) => ({
          ...prev,
          email: {
            valid: isAvailable,
            message: isAvailable ? "Email is available" : "Already registered",
            checking: false,
          },
        }));
        if (!isAvailable) runShake();
      }
    } catch (error) {
      setValidation((prev) => ({
        ...prev,
        email: { valid: true, message: "", checking: false },
      }));
    }
  };

  const checkPhoneUniqueness = async (phone: string) => {
    if (!phone || phone === user?.contact_number) {
      setValidation((prev) => ({
        ...prev,
        contact_number: { valid: true, message: "", checking: false },
      }));
      return;
    }

    if (phone.length < 11) {
      setValidation((prev) => ({
        ...prev,
        contact_number: {
          valid: false,
          message: "Enter a valid 11-digit number",
          checking: false,
        },
      }));
      return;
    }

    setValidation((prev) => ({
      ...prev,
      contact_number: {
        ...prev.contact_number,
        checking: true,
        message: "Checking…",
      },
    }));

    try {
      const response = await api.post("/check-contact-number", {
        contact_number: phone,
      });
      if (response.data.success) {
        const isAvailable = response.data.available;
        setValidation((prev) => ({
          ...prev,
          contact_number: {
            valid: isAvailable,
            message: isAvailable ? "Available" : "Already registered",
            checking: false,
          },
        }));
        if (!isAvailable) runShake();
      }
    } catch (error) {
      setValidation((prev) => ({
        ...prev,
        contact_number: { valid: true, message: "", checking: false },
      }));
    }
  };

  const runShake = () => {
    Animated.sequence([
      Animated.timing(shakeAnimation, {
        toValue: 10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: -10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: 0,
        duration: 50,
        useNativeDriver: true,
      }),
    ]).start();
  };

  useEffect(() => {
    if (emailDebounceTimer.current) clearTimeout(emailDebounceTimer.current);
    if (formData.email && formData.email !== user?.email) {
      emailDebounceTimer.current = setTimeout(
        () => checkEmailUniqueness(formData.email),
        500,
      );
    }
    return () => {
      if (emailDebounceTimer.current) clearTimeout(emailDebounceTimer.current);
    };
  }, [formData.email]);

  useEffect(() => {
    if (phoneDebounceTimer.current) clearTimeout(phoneDebounceTimer.current);
    if (
      formData.contact_number &&
      formData.contact_number !== user?.contact_number
    ) {
      phoneDebounceTimer.current = setTimeout(
        () => checkPhoneUniqueness(formData.contact_number),
        500,
      );
    }
    return () => {
      if (phoneDebounceTimer.current) clearTimeout(phoneDebounceTimer.current);
    };
  }, [formData.contact_number]);

  const updateProfileMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      const response = await api.put("/student/profile", data);
      return response.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      if (data.user) updateUser(data.user);
      setIsEditing(false);
      setSaveError(null);
      Alert.alert("Success", "Profile updated successfully");
    },
    onError: (error: any) => {
      let errorMessage = "Failed to update profile";
      if (error.response?.data?.errors) {
        const errors = error.response.data.errors;
        errorMessage = Object.values(errors).flat().join("\n");
      } else if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      }
      setSaveError(errorMessage);
      Alert.alert("Update Failed", errorMessage);
    },
  });

  const validateForm = (): boolean => {
    if (!validation.email.valid) {
      Alert.alert("Invalid Email", validation.email.message);
      return false;
    }
    if (!validation.contact_number.valid) {
      Alert.alert("Invalid Phone", validation.contact_number.message);
      return false;
    }
    if (!formData.first_name.trim()) {
      Alert.alert("Error", "First name is required");
      return false;
    }
    if (!formData.last_name.trim()) {
      Alert.alert("Error", "Last name is required");
      return false;
    }
    return true;
  };

  const handleSave = () => {
    if (validateForm()) {
      setSaveError(null);
      updateProfileMutation.mutate(formData);
    }
  };

  const handleCancel = () => {
    setIsEditing(false);
    setFormData({
      first_name: user?.first_name || "",
      last_name: user?.last_name || "",
      email: user?.email || "",
      contact_number: user?.contact_number || "",
    });
    setValidation({
      email: { valid: true, message: "", checking: false },
      contact_number: { valid: true, message: "", checking: false },
    });
    setSaveError(null);
  };

  const handleLogout = () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", onPress: logout, style: "destructive" },
    ]);
  };

  const getProfilePhotoUrl = (): string | null => {
    const photoUser = profile?.user ?? user;
    const url = resolvePhotoUrl(photoUser, API_URL);
    return url ? `${url}${url.includes('?') ? '&' : '?'}refresh=${imageCacheBust}` : null;
  };

  const getAvatarText = () => {
    const firstName = profile?.user?.first_name || user?.first_name;
    const lastName = profile?.user?.last_name || user?.last_name;
    if (firstName && lastName)
      return `${firstName[0]}${lastName[0]}`.toUpperCase();
    return "U";
  };

  const profilePhotoUrl = getProfilePhotoUrl();
  useEffect(() => { setPhotoFailed(false); setImageLoading(!!profilePhotoUrl); }, [profilePhotoUrl]);

  const handleRefresh = async () => {
    if (!isStudent) return;
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  /* ---------------- Nav items ---------------- */
  const sharedNavItems = [
    {
      icon: "megaphone-outline" as IconName,
      label: "Bulletin Board",
      screen: "BulletinBoard",
    },
  ];

  const studentNavItems = [
    {
      icon: "book-outline" as IconName,
      label: "My Classes",
      screen: "Classes",
    },
    {
      icon: "document-text-outline" as IconName,
      label: "My Documents",
      screen: "Documents",
    },
    {
      icon: "ribbon-outline" as IconName,
      label: "My Certificates",
      screen: "Certificates",
    },
    {
      icon: "calendar-outline" as IconName,
      label: "Activities",
      screen: "Activities",
    },
    {
      icon: "swap-horizontal-outline" as IconName,
      label: "Change Component",
      screen: "ComponentChange",
    },
    {
      icon: "stats-chart-outline" as IconName,
      label: "My Status",
      screen: "Status",
    },
    {
      icon: "scan-outline" as IconName,
      label: "Face Registration",
      screen: "FaceRegistration",
    },
  ];

  const facultyNavItems = [
    {
      icon: "people-outline" as IconName,
      label: "My Students",
      screen: "Students",
    },
    {
      icon: "book-outline" as IconName,
      label: "My Classes",
      screen: "Classes",
    },
    {
      icon: "calendar-outline" as IconName,
      label: "Activities",
      screen: "Activities",
    },
  ];

  const navItems = isStudent
    ? [...sharedNavItems, ...studentNavItems]
    : [...sharedNavItems, ...facultyNavItems];

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#FFFFFF"
            colors={[colors.navy[600]]}
          />
        }
      >
        <StatusBar barStyle="light-content" />
        <View style={styles.overscroll} pointerEvents="none" />

        {/* ---------------- Header ---------------- */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.avatarWrap}
            onPress={handlePhotoMenu}
            activeOpacity={0.85}
            disabled={uploadingPhoto}
            accessibilityRole="button"
            accessibilityLabel="Change profile photo"
          >
            {profilePhotoUrl && !photoFailed ? (
              <>
                {imageLoading && (
                  <View style={styles.avatarLoading}>
                    <ActivityIndicator
                      size="large"
                      color={colors.primary[500]}
                    />
                  </View>
                )}
                <Image
                  source={{ uri: profilePhotoUrl }}
                  style={styles.avatarImage}
                  onLoad={() => setImageLoading(false)}
                  onError={() => { setImageLoading(false); setPhotoFailed(true); }}
                  onLoadEnd={() => setImageLoading(false)}
                  resizeMode="cover"
                />
              </>
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarText}>{getAvatarText()}</Text>
              </View>
            )}

            <View style={styles.avatarEditBadge}>
              {uploadingPhoto ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Ionicons name="camera" size={16} color="#FFF" />
              )}
            </View>
          </TouchableOpacity>

          <Text style={styles.headerName}>
            {profile?.user?.first_name || user?.first_name}{" "}
            {profile?.user?.last_name || user?.last_name}
          </Text>

          <View style={styles.headerChips}>
            <View style={styles.headerChip}>
              <Ionicons
                name={isFaculty ? "briefcase-outline" : "school-outline"}
                size={13}
                color={colors.gold[200]}
              />
              <Text style={styles.headerChipText}>
                {isFaculty ? "Faculty" : "Student"}
              </Text>
            </View>
            {isStudent && profile?.student_id && (
              <View style={styles.headerChip}>
                <Ionicons
                  name="id-card-outline"
                  size={13}
                  color={colors.gold[200]}
                />
                <Text style={styles.headerChipText}>{profile.student_id}</Text>
              </View>
            )}
            {isStudent && profile && (
              <View style={styles.headerChip}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: getStatusColor(
                        profile.completion_status,
                      ),
                    },
                  ]}
                />
                <Text style={styles.headerChipText}>
                  {getStatusLabel(profile.completion_status)}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* ---------------- Personal Info Card ---------------- */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderIconWrap}>
              <Ionicons
                name="person-outline"
                size={16}
                color={colors.gold[700]}
              />
            </View>
            <Text style={styles.cardHeaderText}>Personal information</Text>
            {!isEditing && (
              <TouchableOpacity
                onPress={() => setIsEditing(true)}
                activeOpacity={0.75}
                style={styles.editBtn}
                accessibilityRole="button"
                accessibilityLabel="Edit personal information"
              >
                <Ionicons
                  name="create-outline"
                  size={14}
                  color={colors.primary[600]}
                />
                <Text style={styles.editBtnText}>Edit</Text>
              </TouchableOpacity>
            )}
          </View>

          {isEditing ? (
            <View style={styles.form}>
              <EditField
                label="First name"
                required
                inputProps={{
                  value: formData.first_name,
                  onChangeText: (t) => {
                    setFormData({ ...formData, first_name: t });
                    setSaveError(null);
                  },
                  placeholder: "Enter first name",
                  autoCapitalize: "words",
                  autoComplete: "name-given",
                  textContentType: "givenName",
                }}
              />

              <EditField
                label="Last name"
                required
                inputProps={{
                  value: formData.last_name,
                  onChangeText: (t) => {
                    setFormData({ ...formData, last_name: t });
                    setSaveError(null);
                  },
                  placeholder: "Enter last name",
                  autoCapitalize: "words",
                  autoComplete: "name-family",
                  textContentType: "familyName",
                }}
              />

              <EditField
                label="Email"
                required
                validation={validation.email}
                shake={shakeAnimation}
                inputProps={{
                  value: formData.email,
                  onChangeText: (t) => {
                    setFormData({ ...formData, email: t.toLowerCase().trim() });
                    setSaveError(null);
                  },
                  placeholder: "Enter email address",
                  keyboardType: "email-address",
                  autoCapitalize: "none",
                  autoCorrect: false,
                  autoComplete: "email",
                  textContentType: "emailAddress",
                }}
              />

              <EditField
                label="Contact number"
                validation={validation.contact_number}
                shake={shakeAnimation}
                hint="Format: 0917XXXXXXX (11 digits)"
                inputProps={{
                  value: formData.contact_number,
                  onChangeText: (t) => {
                    const cleaned = t.replace(/[^0-9]/g, "").slice(0, 11);
                    setFormData({ ...formData, contact_number: cleaned });
                    setSaveError(null);
                  },
                  placeholder: "0917XXXXXXX",
                  keyboardType: "phone-pad",
                  maxLength: 11,
                  autoComplete: "tel",
                  textContentType: "telephoneNumber",
                }}
              />

              {saveError && (
                <View
                  style={styles.saveErrorBox}
                  accessibilityLiveRegion="polite"
                >
                  <Ionicons
                    name="alert-circle"
                    size={18}
                    color={colors.red[500]}
                  />
                  <Text style={styles.saveErrorText}>{saveError}</Text>
                </View>
              )}

              <View style={styles.editActions}>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.cancelBtn]}
                  onPress={handleCancel}
                  disabled={updateProfileMutation.isPending}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    styles.saveBtn,
                    (!validation.email.valid ||
                      !validation.contact_number.valid) &&
                      styles.saveBtnDisabled,
                  ]}
                  onPress={handleSave}
                  disabled={
                    updateProfileMutation.isPending ||
                    !validation.email.valid ||
                    !validation.contact_number.valid
                  }
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ busy: updateProfileMutation.isPending }}
                >
                  {updateProfileMutation.isPending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                      <Text style={styles.saveBtnText}>Save changes</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.infoList}>
              <ProfileRow
                icon="person-outline"
                label="Name"
                value={`${profile?.user?.first_name || user?.first_name} ${profile?.user?.last_name || user?.last_name}`}
              />
              <ProfileRow
                icon="mail-outline"
                label="Email"
                value={profile?.user?.email || user?.email || "-"}
              />
              <ProfileRow
                icon="call-outline"
                label="Contact"
                value={
                  profile?.user?.contact_number ||
                  user?.contact_number ||
                  "Not set"
                }
              />
              {isStudent && profile && (
                <>
                  <ProfileRow
                    icon="id-card-outline"
                    label="Student ID"
                    value={profile.student_id}
                  />
                  <ProfileRow
                    icon="school-outline"
                    label="Course"
                    value={profile.course || "Not set"}
                  />
                  <ProfileRow
                    icon="calendar-outline"
                    label="Year level"
                    value={
                      profile.year_level
                        ? `Year ${profile.year_level}`
                        : "Not set"
                    }
                  />
                  <ProfileRow
                    icon="people-outline"
                    label="Section"
                    value={profile.section || "Not set"}
                  />
                  <ProfileRow
                    icon="flag-outline"
                    label="NSTP Component"
                    value={
                      profile.nstp_component_selected?.toUpperCase() ||
                      "Not assigned"
                    }
                  />
                  {profile.gender && (
                    <ProfileRow
                      icon="male-female-outline"
                      label="Gender"
                      value={
                        profile.gender.charAt(0).toUpperCase() +
                        profile.gender.slice(1)
                      }
                    />
                  )}
                  {profile.birth_date && (
                    <ProfileRow
                      icon="gift-outline"
                      label="Birth date"
                      value={new Date(profile.birth_date).toLocaleDateString()}
                    />
                  )}
                  {profile.address && (
                    <ProfileRow
                      icon="location-outline"
                      label="Address"
                      value={profile.address}
                    />
                  )}
                </>
              )}
              {isFaculty && (
                <ProfileRow
                  icon="flag-outline"
                  label="Component"
                  value={user?.nstp_component?.toUpperCase() || "Not assigned"}
                />
              )}
            </View>
          )}
        </View>

        {/* ---------------- Student Progress ---------------- */}
        {isStudent && profile && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardHeaderIconWrap}>
                <Ionicons
                  name="stats-chart-outline"
                  size={16}
                  color={colors.gold[700]}
                />
              </View>
              <Text style={styles.cardHeaderText}>Training progress</Text>
            </View>

            <View style={styles.hoursRow}>
              <View style={styles.hoursBox}>
                <Text style={styles.hoursValue}>
                  {profile.completed_training_hours || 0}
                </Text>
                <Text style={styles.hoursLabel}>Completed</Text>
              </View>
              <View style={styles.hoursDivider} />
              <View style={styles.hoursBox}>
                <Text style={styles.hoursValue}>{REQUIRED_HOURS}</Text>
                <Text style={styles.hoursLabel}>Required</Text>
              </View>
              <View style={styles.hoursDivider} />
              <View style={styles.hoursBox}>
                <Text style={[styles.hoursValue, { color: colors.gold[700] }]}>
                  {Math.min(
                    Math.round(
                      ((profile.completed_training_hours || 0) /
                        REQUIRED_HOURS) *
                        100,
                    ),
                    100,
                  )}
                  %
                </Text>
                <Text style={styles.hoursLabel}>Progress</Text>
              </View>
            </View>

            <View style={styles.progressTrack} accessibilityRole="progressbar">
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(
                      ((profile.completed_training_hours || 0) /
                        REQUIRED_HOURS) *
                        100,
                      100,
                    )}%`,
                  },
                ]}
              />
            </View>

            <View style={styles.eligibleRow}>
              <Ionicons
                name={
                  profile.is_eligible_for_completion
                    ? "checkmark-circle"
                    : "hourglass-outline"
                }
                size={16}
                color={
                  profile.is_eligible_for_completion
                    ? colors.green[500]
                    : colors.yellow[500]
                }
              />
              <Text style={styles.eligibleText}>
                {profile.is_eligible_for_completion
                  ? "Eligible for completion"
                  : "Not yet eligible for completion"}
              </Text>
            </View>
          </View>
        )}

        {/* ---------------- Quick Navigation ---------------- */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderIconWrap}>
              <Ionicons
                name="apps-outline"
                size={16}
                color={colors.gold[700]}
              />
            </View>
            <Text style={styles.cardHeaderText}>Quick navigation</Text>
          </View>

          {navItems.map((item, index) => (
            <TouchableOpacity
              key={index}
              style={[
                styles.navItem,
                index < navItems.length - 1 && styles.navItemBorder,
              ]}
              onPress={() => {
                try {
                  navigation.navigate(item.screen);
                } catch (error) {
                  Alert.alert("Info", "This feature will be available soon");
                }
              }}
              activeOpacity={0.75}
            >
              <View style={styles.navIconWrap}>
                <Ionicons name={item.icon} size={20} color={colors.navy[600]} />
              </View>
              <Text style={styles.navLabel}>{item.label}</Text>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.gray[400]}
              />
            </TouchableOpacity>
          ))}
        </View>

        {/* ---------------- Settings ---------------- */}
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => navigation.navigate("Settings")}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Open settings"
          >
            <View style={styles.navIconWrap}>
              <Ionicons
                name="settings-outline"
                size={20}
                color={colors.navy[600]}
              />
            </View>
            <Text style={styles.navLabel}>Settings</Text>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.gray[400]}
            />
          </TouchableOpacity>
        </View>

        {/* ---------------- Logout ---------------- */}
        <View style={styles.logoutSection}>
          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleLogout}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Ionicons
              name="log-out-outline"
              size={20}
              color={colors.red[500]}
            />
            <Text style={styles.logoutButtonText}>Sign Out</Text>
          </TouchableOpacity>
          <Text style={styles.versionText}>NSTP App v1.0.0</Text>
        </View>
      </ScrollView>

      {/* ---------------- Photo sheet ---------------- */}
      <Modal
        visible={photoSheetVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoSheetVisible(false)}
      >
        <View style={styles.sheetBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setPhotoSheetVisible(false)}
            accessibilityLabel="Close photo options"
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Profile photo</Text>

            <SheetOption
              icon="camera-outline"
              label="Take photo"
              onPress={() => runAfterSheet(handleTakePhoto)}
            />
            <SheetOption
              icon="images-outline"
              label="Choose from library"
              onPress={() => runAfterSheet(handlePickPhoto)}
            />
            {!!profilePhotoUrl && (
              <SheetOption
                icon="trash-outline"
                label="Remove photo"
                destructive
                onPress={() => runAfterSheet(handleRemovePhoto)}
              />
            )}

            <TouchableOpacity
              style={styles.sheetCancel}
              onPress={() => setPhotoSheetVisible(false)}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

/* ------------------------------------------------------------------ */

const SheetOption: React.FC<{
  icon: IconName;
  label: string;
  onPress: () => void;
  destructive?: boolean;
}> = ({ icon, label, onPress, destructive }) => (
  <TouchableOpacity
    style={styles.sheetOption}
    onPress={onPress}
    activeOpacity={0.75}
    accessibilityRole="button"
  >
    <View
      style={[
        styles.sheetOptionIcon,
        destructive && { backgroundColor: colors.red[50] },
      ]}
    >
      <Ionicons
        name={icon}
        size={20}
        color={destructive ? colors.red[500] : colors.navy[600]}
      />
    </View>
    <Text
      style={[
        styles.sheetOptionText,
        destructive && { color: colors.red[500] },
      ]}
    >
      {label}
    </Text>
  </TouchableOpacity>
);

/* ------------------------------------------------------------------ */

const EditField: React.FC<{
  label: string;
  required?: boolean;
  hint?: string;
  validation?: { valid: boolean; message: string; checking: boolean };
  shake?: Animated.Value;
  inputProps: React.ComponentProps<typeof TextInput>;
}> = ({ label, required, hint, validation, shake, inputProps }) => {
  const [focused, setFocused] = useState(false);
  const hasError = !!validation?.message && !validation.valid;

  let accessory: React.ReactNode = null;
  if (validation) {
    if (validation.checking)
      accessory = (
        <ActivityIndicator size="small" color={colors.primary[500]} />
      );
    else if (validation.message && validation.valid)
      accessory = (
        <Ionicons name="checkmark-circle" size={20} color={colors.green[500]} />
      );
    else if (hasError)
      accessory = (
        <Ionicons name="alert-circle" size={20} color={colors.red[500]} />
      );
  }

  return (
    <View style={styles.inputContainer}>
      <Text style={styles.label}>
        {label}
        {required && <Text style={styles.required}> *</Text>}
      </Text>
      <Animated.View
        style={[
          styles.inputWrap,
          focused && styles.inputWrapFocused,
          hasError && styles.inputWrapError,
          shake ? { transform: [{ translateX: shake }] } : null,
        ]}
      >
        <TextInput
          style={[styles.input, accessory ? styles.inputWithIcon : null]}
          placeholderTextColor={colors.gray[400]}
          selectionColor={colors.navy[600]}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...inputProps}
        />
        {accessory ? (
          <View style={styles.inputIconRight}>{accessory}</View>
        ) : null}
      </Animated.View>
      {!!validation?.message && (
        <Text
          style={[
            styles.validationMsg,
            validation.valid ? styles.validationOk : styles.validationErr,
          ]}
          accessibilityLiveRegion="polite"
        >
          {validation.message}
        </Text>
      )}
      {!!hint && <Text style={styles.hintText}>{hint}</Text>}
    </View>
  );
};

/* ------------------------------------------------------------------ */

const ProfileRow: React.FC<{
  icon: IconName;
  label: string;
  value: string;
}> = ({ icon, label, value }) => (
  <View style={styles.infoRow}>
    <Ionicons
      name={icon}
      size={16}
      color={colors.gray[500]}
      style={styles.infoIcon}
    />
    <Text style={styles.infoLabel}>{label}</Text>
    <Text style={styles.infoValue} numberOfLines={2}>
      {value}
    </Text>
  </View>
);

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.gray[50] },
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

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 72,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  avatarWrap: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: spacing.md,
    position: "relative",
  },
  avatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    resizeMode: "cover",
    borderWidth: 3,
    borderColor: colors.gold[200],
  },
  avatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.gold[50],
    borderWidth: 3,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLoading: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gray[100],
  },
  avatarText: {
    fontSize: 34,
    fontWeight: "700",
    color: colors.navy[900],
  },
  avatarEditBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary[500],
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: colors.navy[900],
  },
  headerName: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  headerChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  headerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  headerChipText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 12,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },

  /* Card */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  cardHeaderIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.gold[50],
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeaderText: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "700",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    flex: 1,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.primary[50],
  },
  editBtnText: {
    ...typography.caption,
    color: colors.primary[600],
    fontWeight: "700",
    fontSize: 12,
  },

  /* Info rows */
  infoList: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  infoIcon: { marginTop: 2 },
  infoLabel: {
    ...typography.bodySmall,
    color: colors.gray[500],
    width: 110,
    fontSize: 13,
  },
  infoValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "600",
    flex: 1,
    fontSize: 13,
  },

  /* Form */
  form: { padding: spacing.md },
  inputContainer: { marginBottom: spacing.md },
  label: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[700],
    marginBottom: spacing.xs,
    fontSize: 13,
  },
  required: { color: colors.red[500] },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    minHeight: 50,
  },
  inputWrapFocused: { borderColor: colors.navy[600] },
  inputWrapError: { borderColor: colors.red[500] },
  input: {
    ...typography.body,
    color: colors.navy[900],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 50,
    backgroundColor: "#FFFFFF",
    fontSize: 15,
    borderRadius: 12,
    flex: 1,
  },
  inputWithIcon: { paddingRight: 44 },
  inputIconRight: {
    position: "absolute",
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  validationMsg: {
    ...typography.caption,
    marginTop: 4,
    fontSize: 12,
    paddingHorizontal: 4,
  },
  validationOk: { color: colors.green[600] },
  validationErr: { color: colors.red[500] },
  hintText: {
    ...typography.caption,
    color: colors.gray[400],
    marginTop: 2,
    fontSize: 11,
  },
  saveErrorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.red[50],
    padding: spacing.sm,
    borderRadius: 10,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.red[200],
  },
  saveErrorText: {
    ...typography.caption,
    color: colors.red[700],
    flex: 1,
    fontSize: 12,
  },
  editActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.md,
    borderRadius: 12,
    minHeight: 50,
  },
  cancelBtn: { backgroundColor: colors.gray[100] },
  cancelBtnText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
  saveBtn: { backgroundColor: colors.navy[600] },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
  },

  /* Progress */
  hoursRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  hoursBox: { flex: 1, alignItems: "center" },
  hoursValue: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "800",
    fontSize: 20,
  },
  hoursLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 11,
    marginTop: 2,
  },
  hoursDivider: { width: 1, height: 32, backgroundColor: colors.gray[200] },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.gray[200],
    overflow: "hidden",
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
    backgroundColor: colors.gold[500],
  },
  eligibleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.sm,
    backgroundColor: colors.gold[50],
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.gold[200],
  },
  eligibleText: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "600",
    fontSize: 13,
    flex: 1,
  },

  /* Nav */
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  navItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  navIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gold[50],
    alignItems: "center",
    justifyContent: "center",
  },
  navLabel: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
    flex: 1,
  },

  /* Logout */
  logoutSection: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    alignItems: "center",
    marginTop: spacing.lg,
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: colors.red[500],
    paddingVertical: spacing.md,
    borderRadius: 14,
    width: "100%",
    minHeight: 52,
  },
  logoutButtonText: {
    ...typography.body,
    color: colors.red[500],
    fontWeight: "700",
    fontSize: 15,
  },
  versionText: {
    ...typography.caption,
    color: colors.gray[400],
    marginTop: spacing.md,
  },

  /* Photo sheet */
  sheetBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,23,42,0.5)",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: Platform.OS === "ios" ? spacing.xl : spacing.lg,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gray[200],
    marginBottom: spacing.md,
  },
  sheetTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  sheetOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  sheetOptionIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.gold[50],
    alignItems: "center",
    justifyContent: "center",
  },
  sheetOptionText: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
  },
  sheetCancel: {
    marginTop: spacing.sm,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCancelText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
});

export default ProfileScreen;
