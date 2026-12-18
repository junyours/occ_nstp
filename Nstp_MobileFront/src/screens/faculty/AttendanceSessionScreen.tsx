// src/screens/faculty/AttendanceSessionScreen.tsx
import React, { useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Modal,
  TextInput,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { useClasses } from "../../hooks/useOptions";
import { colors, spacing, typography } from "../../styles";
import { Ionicons } from "@expo/vector-icons";
import { getAccurateLocation, describeLocationFailure } from "../../services/LocationService";
import {
  Map as MapLibreMap,
  Camera as MapLibreCamera,
  ViewAnnotation,
  UserLocation,
  type CameraRef,
} from "@maplibre/maplibre-react-native";
import { OSM_STYLE, DEFAULT_CENTER_LNGLAT } from "../../constants/mapStyles";

// Format a Date as "YYYY-MM-DD HH:mm" using LOCAL time (not UTC).
const toLocalDateTimeString = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
};

// Strings with a timezone (Z or +08:00) are parsed normally; plain
// "YYYY-MM-DD HH:mm[:ss]" strings are treated as LOCAL time (reliable on Hermes).
const parseDateTime = (s: string) => {
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(s.trim())) return new Date(s);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return new Date(s);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
};

interface AttendanceSession {
  id: number;
  component: string;
  class_id: number | null;
  class?: { id: number; name: string };
  description: string;
  start_time: string;
  end_time: string;
  scheduled_start: string | null;
  scheduled_end: string | null;
  is_scheduled: boolean;
  status: "active" | "closed";
  logs_count: number;
  require_location?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number;
}

type Filter = "all" | "active" | "closed";

const AttendanceSessionScreen: React.FC = ({ navigation }: any) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showClassPicker, setShowClassPicker] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);

  const { data: classes = [], isLoading: classesLoading } = useClasses();

  const [tempLocation, setTempLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [isGettingLocation, setIsGettingLocation] = useState(false);

  const cameraRef = useRef<CameraRef>(null);

  const [formData, setFormData] = useState({
    class_id: null as number | null,
    component: user?.nstp_component || "",
    section: "",
    description: "",
    scheduled_start: "",
    scheduled_end: "",
    grace_period_minutes: 15,
    require_location: false,
    latitude: null as number | null,
    longitude: null as number | null,
    geofence_radius: 100,
  });

  const {
    data: sessions = [],
    isLoading,
    refetch,
    error,
  } = useQuery<AttendanceSession[]>({
    queryKey: ["faculty", "attendance-sessions"],
    queryFn: async () => {
      const response = await api.get("/attendance/sessions");
      return response.data.data || [];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      const response = await api.post("/attendance/session", payload);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["faculty", "attendance-sessions"],
      });
      setShowCreateModal(false);
      resetForm();
      Alert.alert("Success", "Attendance session scheduled successfully!");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message ||
          error.message ||
          "Failed to create attendance session",
      );
    },
  });

  const closeMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await api.patch(`/attendance/session/${id}/close`);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["faculty", "attendance-sessions"],
      });
      Alert.alert("Success", "Session closed successfully");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to close session",
      );
    },
  });

  const resetForm = () => {
    setFormData({
      class_id: null,
      component: user?.nstp_component || "",
      section: "",
      description: "",
      scheduled_start: "",
      scheduled_end: "",
      grace_period_minutes: 15,
      require_location: false,
      latitude: null,
      longitude: null,
      geofence_radius: 100,
    });
    setTempLocation(null);
  };

  const getDefaultStart = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() + 15);
    return toLocalDateTimeString(d);
  };

  const getDefaultEnd = () => {
    const d = new Date();
    d.setHours(d.getHours() + 2);
    return toLocalDateTimeString(d);
  };

  const formatDateTime = (s: string) => {
    if (!s) return "";
    try {
      const d = parseDateTime(s);
      return d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return s;
    }
  };

  const handleCreate = () => {
    if (!formData.component) {
      Alert.alert("Error", "Component is required");
      return;
    }
    if (!formData.class_id) {
      Alert.alert("Error", "Please select a class");
      return;
    }
    if (!formData.scheduled_start || !formData.scheduled_end) {
      Alert.alert("Error", "Please set start and end date/time");
      return;
    }

    const start = parseDateTime(formData.scheduled_start);
    const end = parseDateTime(formData.scheduled_end);

    if (start >= end) {
      Alert.alert("Error", "End time must be after start time");
      return;
    }

    if (formData.require_location) {
      if (!formData.latitude || !formData.longitude) {
        Alert.alert("Error", "Please set a location for attendance");
        return;
      }
      if (formData.geofence_radius < 10) {
        Alert.alert("Error", "Geofence radius must be at least 10 meters");
        return;
      }
    }

    const payload = {
      component: formData.component,
      section: formData.section || undefined,
      description: formData.description || undefined,
      scheduled_start: formData.scheduled_start,
      scheduled_end: formData.scheduled_end,
      grace_period_minutes: formData.grace_period_minutes,
      is_scheduled: true,
      require_location: formData.require_location,
      latitude: formData.require_location ? formData.latitude : null,
      longitude: formData.require_location ? formData.longitude : null,
      geofence_radius: formData.geofence_radius,
      class_id: formData.class_id,
    };

    createMutation.mutate(payload);
  };

  const handleClose = (id: number) => {
    Alert.alert(
      "Close Session",
      "Are you sure you want to close this session?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Close",
          onPress: () => closeMutation.mutate(id),
          style: "destructive",
        },
      ],
    );
  };

  const getCurrentLocation = async () => {
    setIsGettingLocation(true);
    try {
      const loc = await getAccurateLocation({timeoutMs:20000});
      if (!loc.ok) { Alert.alert("Location Problem",describeLocationFailure(loc.reason,loc.accuracy)); return; }
      const {latitude,longitude} = loc;
      setTempLocation({ lat: latitude, lng: longitude });
      setFormData({ ...formData, latitude, longitude });

      setTimeout(() => {
        cameraRef.current?.flyTo({
          center: [longitude, latitude],
          zoom: 16,
          duration: 500,
        });
      }, 200);

      Alert.alert("Location acquired", `Reported GPS accuracy: ±${Math.round(loc.accuracy)} m. Review the venue pin before saving.`);
    } catch (error) {
      Alert.alert("Error", "Failed to get your location");
    } finally {
      setIsGettingLocation(false);
    }
  };

  const handleMapPress = (e: any) => {
    const [longitude, latitude] = e.nativeEvent.lngLat;
    setTempLocation({ lat: latitude, lng: longitude });
  };

  const handleMarkerDragEnd = (e: any) => {
    const [longitude, latitude] = e.nativeEvent.lngLat;
    setTempLocation({ lat: latitude, lng: longitude });
  };

  const confirmMapLocation = () => {
    if (tempLocation) {
      setFormData({
        ...formData,
        latitude: tempLocation.lat,
        longitude: tempLocation.lng,
      });
      setShowMapPicker(false);
    }
  };

  const selectedClass = classes.find((c: any) => c.id === formData.class_id);

  const handleSelectClass = (cls: any) => {
    const section = cls.name
      ? cls.name.replace(/^.*Section\s*/i, "").split(" ")[0] || ""
      : "";

    setFormData({
      ...formData,
      class_id: cls.id,
      section,
      component: cls.component_type || formData.component,
    });
    setShowClassPicker(false);
  };

  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading sessions…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <View style={styles.errorIconWrap}>
          <Ionicons name="cloud-offline-outline" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.errorTitle}>Couldn't load sessions</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => refetch()}>
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.retryButtonText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const activeSessions = sessions.filter((s) => s.status === "active");
  const closedSessions = sessions.filter((s) => s.status === "closed");

  const visible =
    filter === "active"
      ? activeSessions
      : filter === "closed"
      ? closedSessions
      : sessions;

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: sessions.length },
    { key: "active", label: "Active", count: activeSessions.length },
    { key: "closed", label: "Closed", count: closedSessions.length },
  ];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refetch();
              setRefreshing(false);
            }}
            tintColor="#FFFFFF"
            colors={[colors.navy[600]]}
          />
        }
      >
        <View style={styles.overscroll} pointerEvents="none" />

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Attendance</Text>
              <Text style={styles.subtitle}>Manage your sessions</Text>
            </View>
            <TouchableOpacity
              style={styles.createButton}
              onPress={() => {
                resetForm();
                setFormData((f) => ({
                  ...f,
                  scheduled_start: getDefaultStart(),
                  scheduled_end: getDefaultEnd(),
                }));
                setShowCreateModal(true);
              }}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={18} color={colors.navy[900]} />
              <Text style={styles.createButtonText}>New</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Summary */}
        <View style={styles.summary}>
          <SummaryItem value={sessions.length} label="Total" />
          <View style={styles.summaryDivider} />
          <SummaryItem value={activeSessions.length} label="Active" accent={colors.green[500]} />
          <View style={styles.summaryDivider} />
          <SummaryItem value={closedSessions.length} label="Closed" accent={colors.gray[400]} />
        </View>

        {/* Filters */}
        {sessions.length > 0 && (
          <View style={styles.filterRow}>
            {filters.map((f) => {
              const active = filter === f.key;
              return (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  onPress={() => setFilter(f.key)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {f.label}
                  </Text>
                  <View style={[styles.filterCount, active && styles.filterCountActive]}>
                    <Text
                      style={[
                        styles.filterCountText,
                        active && styles.filterCountTextActive,
                      ]}
                    >
                      {f.count}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* List */}
        <View style={styles.list}>
          {sessions.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIconWrap}>
                <Ionicons name="calendar-outline" size={34} color={colors.gold[700]} />
              </View>
              <Text style={styles.emptyTitle}>No sessions yet</Text>
              <Text style={styles.emptyText}>
                Tap "New" to schedule your first session.
              </Text>
            </View>
          ) : visible.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>
                No {filter} sessions
              </Text>
              <TouchableOpacity onPress={() => setFilter("all")}>
                <Text style={styles.linkText}>Show all sessions</Text>
              </TouchableOpacity>
            </View>
          ) : (
            visible.map((session) => {
              const isActive = session.status === "active";
              return (
                <TouchableOpacity
                  key={session.id}
                  style={[styles.card, isActive && styles.cardActive]}
                  onPress={() =>
                    navigation.navigate("AttendanceLogs", { sessionId: session.id })
                  }
                  activeOpacity={0.75}
                >
                  <View style={styles.cardTop}>
                    <View style={styles.sessionCodeRow}>
                      <Text style={styles.sessionCode}>Session #{session.id}</Text>
                      <View
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: isActive
                              ? colors.green[100]
                              : colors.gray[100],
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.statusDot,
                            {
                              backgroundColor: isActive
                                ? colors.green[500]
                                : colors.gray[400],
                            },
                          ]}
                        />
                        <Text
                          style={[
                            styles.statusPillText,
                            {
                              color: isActive
                                ? colors.green[700]
                                : colors.gray[600],
                            },
                          ]}
                        >
                          {session.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.logsCount}>
                      <Ionicons name="people-outline" size={14} color={colors.gray[500]} />
                      <Text style={styles.logsCountText}>
                        {session.logs_count || 0}
                      </Text>
                    </View>
                  </View>

                  {session.class?.name && (
                    <Text style={styles.sessionTitle}>{session.class.name}</Text>
                  )}
                  {session.description && (
                    <Text style={styles.sessionDescription} numberOfLines={2}>
                      {session.description}
                    </Text>
                  )}

                  <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                      <Ionicons name="flag-outline" size={14} color={colors.gray[500]} />
                      <Text style={styles.metaText}>
                        {session.component?.toUpperCase() || "ALL"}
                      </Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Ionicons
                        name="calendar-outline"
                        size={14}
                        color={colors.gray[500]}
                      />
                      <Text style={styles.metaText} numberOfLines={1}>
                        {session.scheduled_start
                          ? formatDateTime(session.scheduled_start)
                          : formatDateTime(session.start_time)}
                      </Text>
                    </View>
                  </View>

                  {session.require_location && session.latitude && (
                    <View style={styles.locationRow}>
                      <Ionicons name="location" size={14} color={colors.primary[600]} />
                      <Text style={styles.locationText}>
                        📍 {session.geofence_radius || 100}m radius
                      </Text>
                    </View>
                  )}

                  {isActive && (
                    <View style={styles.cardFooter}>
                      <TouchableOpacity
                        style={styles.closeButton}
                        onPress={() => handleClose(session.id)}
                        disabled={closeMutation.isPending}
                      >
                        {closeMutation.isPending &&
                        closeMutation.variables === session.id ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <>
                            <Ionicons
                              name="close-circle-outline"
                              size={16}
                              color="#FFFFFF"
                            />
                            <Text style={styles.closeButtonText}>Close session</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* CREATE MODAL */}
      <Modal
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!createMutation.isPending) {
            setShowCreateModal(false);
            resetForm();
          }
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Attendance Session</Text>
              <TouchableOpacity
                onPress={() => {
                  if (!createMutation.isPending) {
                    setShowCreateModal(false);
                    resetForm();
                  }
                }}
                disabled={createMutation.isPending}
              >
                <Ionicons name="close" size={24} color={colors.gray[400]} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalBody}
              contentContainerStyle={styles.modalBodyContent}
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
              keyboardShouldPersistTaps="handled"
            >
              {/* Component */}
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Component</Text>
                <View style={styles.readOnlyField}>
                  <Text style={styles.readOnlyText}>
                    {formData.component?.toUpperCase() || "Not set"}
                  </Text>
                </View>
                <Text style={styles.hintText}>
                  Auto-detected from your faculty profile
                </Text>
              </View>

              {/* Class */}
              <View style={styles.inputContainer}>
                <Text style={styles.label}>
                  Class <Text style={styles.required}>*</Text>
                </Text>
                <TouchableOpacity
                  style={styles.selectButton}
                  onPress={() => setShowClassPicker(true)}
                  disabled={classesLoading}
                >
                  <Text
                    style={[
                      styles.selectButtonText,
                      !selectedClass && styles.selectButtonPlaceholder,
                    ]}
                  >
                    {selectedClass ? selectedClass.name : "Select a class"}
                  </Text>
                  <Ionicons name="chevron-down" size={20} color={colors.gray[400]} />
                </TouchableOpacity>
              </View>

              {/* Description */}
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Description</Text>
                <TextInput
                  style={[styles.input, styles.textarea]}
                  placeholder="e.g. Morning session, Training Day 1"
                  placeholderTextColor={colors.gray[400]}
                  value={formData.description}
                  onChangeText={(t) => setFormData({ ...formData, description: t })}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  editable={!createMutation.isPending}
                />
              </View>

              {/* Start */}
              <View style={styles.inputContainer}>
                <Text style={styles.label}>
                  Start Date & Time <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="YYYY-MM-DD HH:MM"
                  placeholderTextColor={colors.gray[400]}
                  value={formData.scheduled_start}
                  onChangeText={(t) =>
                    setFormData({ ...formData, scheduled_start: t })
                  }
                  editable={!createMutation.isPending}
                />
              </View>

              {/* End */}
              <View style={styles.inputContainer}>
                <Text style={styles.label}>
                  End Date & Time <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="YYYY-MM-DD HH:MM"
                  placeholderTextColor={colors.gray[400]}
                  value={formData.scheduled_end}
                  onChangeText={(t) =>
                    setFormData({ ...formData, scheduled_end: t })
                  }
                  editable={!createMutation.isPending}
                />
              </View>

              {/* Grace period */}
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Grace Period (minutes)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={String(formData.grace_period_minutes)}
                  onChangeText={(t) =>
                    setFormData({
                      ...formData,
                      grace_period_minutes: parseInt(t) || 0,
                    })
                  }
                  editable={!createMutation.isPending}
                />
                <Text style={styles.hintText}>
                  Students within this period are marked Present
                </Text>
              </View>

              <View style={styles.divider} />

              {/* Location checkbox */}
              <TouchableOpacity
                style={styles.checkboxRow}
                onPress={() =>
                  setFormData({
                    ...formData,
                    require_location: !formData.require_location,
                  })
                }
                disabled={createMutation.isPending}
              >
                <View
                  style={[
                    styles.checkbox,
                    formData.require_location && styles.checkboxChecked,
                  ]}
                >
                  {formData.require_location && (
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                  )}
                </View>
                <Text style={styles.checkboxLabel}>
                  Require location for attendance
                </Text>
              </TouchableOpacity>

              {formData.require_location && (
                <View style={styles.locationSection}>
                  {formData.latitude && formData.longitude ? (
                    <View style={styles.locationPreview}>
                      <View style={styles.locationPreviewHeader}>
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color={colors.green[500]}
                        />
                        <Text style={styles.locationPreviewTitle}>Location set</Text>
                      </View>
                      <Text style={styles.locationPreviewText}>
                        Lat: {formData.latitude.toFixed(6)}, Lng:{" "}
                        {formData.longitude.toFixed(6)}
                      </Text>
                      <Text style={styles.locationPreviewText}>
                        Radius: {formData.geofence_radius}m
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.noLocationMessage}>
                      <Ionicons
                        name="location-outline"
                        size={22}
                        color={colors.gray[400]}
                      />
                      <Text style={styles.noLocationText}>No location set</Text>
                    </View>
                  )}

                  <View style={styles.locationButtons}>
                    <TouchableOpacity
                      style={[styles.locationButton, styles.mapButton]}
                      onPress={() => {
                        if (formData.latitude && formData.longitude) {
                          setTempLocation({
                            lat: formData.latitude,
                            lng: formData.longitude,
                          });
                        }
                        setShowMapPicker(true);
                      }}
                    >
                      <Ionicons name="map" size={18} color="#FFFFFF" />
                      <Text style={styles.locationButtonText}>Open Map</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.locationButton, styles.getLocationButton]}
                      onPress={getCurrentLocation}
                      disabled={isGettingLocation}
                    >
                      {isGettingLocation ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Ionicons name="locate" size={18} color="#FFFFFF" />
                          <Text style={styles.locationButtonText}>My Location</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Geofence Radius (m)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={String(formData.geofence_radius)}
                      onChangeText={(t) =>
                        setFormData({
                          ...formData,
                          geofence_radius: Math.max(
                            10,
                            Math.min(1000, parseInt(t) || 100),
                          ),
                        })
                      }
                      editable={!createMutation.isPending}
                    />
                  </View>
                </View>
              )}

              <View style={{ height: spacing.md }} />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.modalActionButton, styles.modalCancelButton]}
                onPress={() => {
                  if (!createMutation.isPending) {
                    setShowCreateModal(false);
                    resetForm();
                  }
                }}
                disabled={createMutation.isPending}
              >
                <Text style={styles.modalCancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalActionButton,
                  styles.modalCreateButton,
                  (!formData.class_id || createMutation.isPending) &&
                    styles.modalCreateDisabled,
                ]}
                onPress={handleCreate}
                disabled={!formData.class_id || createMutation.isPending}
              >
                {createMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.modalCreateButtonText}>Schedule</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* CLASS PICKER */}
      <Modal
        visible={showClassPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowClassPicker(false)}
      >
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerContent}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>Select a Class</Text>
              <TouchableOpacity onPress={() => setShowClassPicker(false)}>
                <Ionicons name="close" size={24} color={colors.gray[400]} />
              </TouchableOpacity>
            </View>

            {classesLoading ? (
              <View style={styles.pickerLoading}>
                <ActivityIndicator size="large" color={colors.primary[500]} />
              </View>
            ) : classes.length > 0 ? (
              <ScrollView>
                {classes.map((cls: any) => (
                  <TouchableOpacity
                    key={cls.id}
                    style={[
                      styles.pickerItem,
                      formData.class_id === cls.id && styles.pickerItemSelected,
                    ]}
                    onPress={() => handleSelectClass(cls)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickerItemTitle}>{cls.name}</Text>
                      <Text style={styles.pickerItemSubtitle}>
                        {cls.component_type?.toUpperCase() || "ALL"}
                        {cls.class_code ? ` • ${cls.class_code}` : ""}
                        {cls.school_year ? ` • ${cls.school_year}` : ""}
                      </Text>
                    </View>
                    {formData.class_id === cls.id && (
                      <Ionicons name="checkmark" size={20} color={colors.primary[500]} />
                    )}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.pickerEmpty}>
                <Text style={styles.pickerEmptyText}>No classes available</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* MAP PICKER */}
      <Modal
        visible={showMapPicker}
        animationType="slide"
        onRequestClose={() => setShowMapPicker(false)}
      >
        <View style={styles.mapModalContainer}>
          <View style={styles.mapModalHeader}>
            <Text style={styles.mapModalTitle}>Select Location</Text>
            <TouchableOpacity onPress={() => setShowMapPicker(false)}>
              <Ionicons name="close" size={28} color={colors.gray[400]} />
            </TouchableOpacity>
          </View>

          <MapLibreMap
            style={styles.mapView}
            mapStyle={OSM_STYLE}
            onPress={handleMapPress}
            attribution={false}
          >
            <MapLibreCamera
              ref={cameraRef}
              initialViewState={{
                center: tempLocation
                  ? [tempLocation.lng, tempLocation.lat]
                  : DEFAULT_CENTER_LNGLAT,
                zoom: 16,
              }}
            />

            <UserLocation animated accuracy />

            {tempLocation && (
              <ViewAnnotation
                id="picked-location"
                lngLat={[tempLocation.lng, tempLocation.lat]}
                draggable
                onDragEnd={handleMarkerDragEnd}
                anchor="bottom"
              >
                <View style={styles.pinWrapper}>
                  <View style={styles.pinBubble}>
                    <Ionicons name="location" size={14} color="#fff" />
                  </View>
                  <View style={styles.pinTail} />
                  <View style={styles.pinShadow} />
                </View>
              </ViewAnnotation>
            )}
          </MapLibreMap>

          <View style={styles.mapModalFooter}>
            {tempLocation && (
              <Text style={styles.mapModalInfoText}>
                Lat: {tempLocation.lat.toFixed(6)}, Lng: {tempLocation.lng.toFixed(6)}
              </Text>
            )}
            <View style={styles.mapModalButtons}>
              <TouchableOpacity
                style={[styles.mapModalButton, styles.mapModalCancel]}
                onPress={() => setShowMapPicker(false)}
              >
                <Text style={styles.mapModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapModalButton, styles.mapModalConfirm]}
                onPress={confirmMapLocation}
                disabled={!tempLocation}
              >
                <Text style={styles.mapModalConfirmText}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const SummaryItem: React.FC<{ value: number; label: string; accent?: string }> = ({
  value,
  label,
  accent,
}) => (
  <View style={styles.summaryItem}>
    <Text style={[styles.summaryValue, accent ? { color: accent } : null]}>
      {value}
    </Text>
    <Text style={styles.summaryLabel}>{label}</Text>
  </View>
);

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
  errorIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FEF2F2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  errorTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.navy[600],
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.lg,
  },
  retryButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  headerText: { flex: 1 },
  title: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "700",
  },
  subtitle: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    marginTop: 4,
  },
  createButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 999,
    backgroundColor: colors.gold[200],
  },
  createButtonText: {
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
  },

  /* Summary */
  summary: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingVertical: spacing.md,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryValue: {
    ...typography.h2,
    color: colors.navy[900],
    fontWeight: "800",
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  summaryDivider: { width: 1, height: 32, backgroundColor: colors.gray[200] },

  /* Filters */
  filterRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  filterChipActive: {
    backgroundColor: colors.navy[600],
    borderColor: colors.navy[600],
  },
  filterText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 13,
  },
  filterTextActive: { color: "#FFFFFF" },
  filterCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  filterCountActive: { backgroundColor: "rgba(255,255,255,0.2)" },
  filterCountText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 11,
  },
  filterCountTextActive: { color: "#FFFFFF" },

  /* List */
  list: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardActive: { borderColor: colors.green[300], borderWidth: 2 },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  sessionCodeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  sessionCode: {
    ...typography.h3,
    color: colors.navy[900],
    fontFamily: "monospace",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "700",
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  logsCount: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  logsCountText: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "600",
    fontSize: 12,
  },
  sessionTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
    marginTop: 2,
  },
  sessionDescription: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: 4,
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
  metaText: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
    flexShrink: 1,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.primary[50],
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary[100],
  },
  locationText: {
    ...typography.caption,
    color: colors.primary[700],
    fontSize: 11,
    fontWeight: "600",
  },
  cardFooter: {
    marginTop: spacing.sm + 2,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  closeButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.sm,
    borderRadius: 12,
    backgroundColor: colors.red[500],
  },
  closeButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },

  /* Empty */
  emptyState: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  emptyIconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  emptyText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
  },
  linkText: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
    marginTop: spacing.sm,
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    width: "92%",
    maxHeight: "88%",
    overflow: "hidden",
    flexDirection: "column",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
    backgroundColor: "#FFFFFF",
  },
  modalTitle: { ...typography.h3, color: colors.navy[900] },
  modalBody: { flexGrow: 1, flexShrink: 1 },
  modalBodyContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  inputContainer: { marginBottom: spacing.md },
  label: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[700],
    marginBottom: spacing.xs,
  },
  required: { color: colors.red[500] },
  input: {
    ...typography.body,
    color: colors.navy[900],
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 50,
    backgroundColor: "#FFFFFF",
  },
  textarea: { minHeight: 80, textAlignVertical: "top" },
  readOnlyField: {
    backgroundColor: colors.gray[100],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 12,
    minHeight: 50,
    justifyContent: "center",
  },
  readOnlyText: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
  },
  hintText: {
    ...typography.caption,
    color: colors.gray[400],
    marginTop: 2,
  },
  selectButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 50,
    backgroundColor: "#FFFFFF",
  },
  selectButtonText: { ...typography.body, color: colors.navy[900], flex: 1 },
  selectButtonPlaceholder: { color: colors.gray[400] },
  divider: {
    height: 1,
    backgroundColor: colors.gray[200],
    marginVertical: spacing.md,
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.gray[300],
    justifyContent: "center",
    alignItems: "center",
  },
  checkboxChecked: {
    backgroundColor: colors.primary[500],
    borderColor: colors.primary[500],
  },
  checkboxLabel: { ...typography.body, color: colors.navy[900], flex: 1 },
  locationSection: { marginTop: spacing.sm },
  locationPreview: {
    backgroundColor: colors.green[50],
    padding: spacing.md,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  locationPreviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: 4,
  },
  locationPreviewTitle: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.green[700],
  },
  locationPreviewText: { ...typography.caption, color: colors.green[600] },
  noLocationMessage: {
    alignItems: "center",
    padding: spacing.md,
    backgroundColor: colors.gray[50],
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  noLocationText: {
    ...typography.body,
    color: colors.gray[400],
    marginTop: 4,
  },
  locationButtons: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  locationButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: 10,
    minHeight: 44,
  },
  mapButton: { backgroundColor: colors.primary[500] },
  getLocationButton: { backgroundColor: colors.navy[600] },
  locationButtonText: {
    ...typography.bodySmall,
    color: "#FFFFFF",
    fontWeight: "600",
  },
  modalFooter: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
    backgroundColor: "#FFFFFF",
  },
  modalActionButton: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: 12,
    alignItems: "center",
    minHeight: 50,
  },
  modalCancelButton: { backgroundColor: colors.gray[100] },
  modalCancelButtonText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "600",
  },
  modalCreateButton: { backgroundColor: colors.navy[600] },
  modalCreateDisabled: { opacity: 0.5 },
  modalCreateButtonText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "600",
  },

  /* Class picker */
  pickerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  pickerContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    width: "90%",
    maxHeight: "70%",
    padding: spacing.lg,
  },
  pickerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
  },
  pickerTitle: { ...typography.h3, color: colors.navy[900] },
  pickerLoading: { alignItems: "center", paddingVertical: spacing.xl },
  pickerItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  pickerItemSelected: { backgroundColor: colors.primary[50] },
  pickerItemTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "500",
  },
  pickerItemSubtitle: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: 2,
  },
  pickerEmpty: { alignItems: "center", paddingVertical: spacing.xl },
  pickerEmptyText: { ...typography.body, color: colors.gray[500] },

  /* Map */
  mapModalContainer: { flex: 1, backgroundColor: "#FFFFFF" },
  mapModalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.lg,
    paddingTop: Platform.OS === "ios" ? spacing.xl : spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
  },
  mapModalTitle: { ...typography.h3, color: colors.navy[900] },
  mapView: { flex: 1 },
  pinWrapper: { alignItems: "center" },
  pinBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#2E7D32",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#fff",
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  pinTail: {
    width: 0,
    height: 0,
    marginTop: -2,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#2E7D32",
  },
  pinShadow: {
    width: 14,
    height: 4,
    borderRadius: 7,
    backgroundColor: "rgba(0,0,0,0.25)",
    marginTop: 2,
  },
  mapModalFooter: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
  },
  mapModalInfoText: {
    ...typography.caption,
    color: colors.gray[600],
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  mapModalButtons: { flexDirection: "row", gap: spacing.sm },
  mapModalButton: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: 12,
    alignItems: "center",
  },
  mapModalCancel: { backgroundColor: colors.gray[100] },
  mapModalCancelText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "600",
  },
  mapModalConfirm: { backgroundColor: colors.primary[500] },
  mapModalConfirmText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "600",
  },
});

export default AttendanceSessionScreen;