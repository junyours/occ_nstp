// src/screens/faculty/ActivityCreateScreen.tsx
import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  ActivityIndicator,
  Platform,
  Modal,
  Dimensions,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  Map as MapLibreMap,
  Camera as MapLibreCamera,
  ViewAnnotation,
  UserLocation,
  GeoJSONSource,
  Layer,
  type CameraRef,
} from "@maplibre/maplibre-react-native";
import * as Location from "expo-location";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { colors, spacing, typography } from "../../styles";
import { OSM_STYLE, DEFAULT_CENTER_LNGLAT } from "../../constants/mapStyles";
import { circleFeature, zoomForRadius, getBestPosition } from "../../utils/geo";

const { width, height } = Dimensions.get("window");

// Format a Date as "YYYY-MM-DD HH:mm:ss" using LOCAL time (not UTC).
const toLocalDateTimeString = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
};

// Parse "YYYY-MM-DD HH:mm:ss" (or ISO "T" form) as LOCAL time, reliably on Hermes.
const parseLocalDateTime = (s: string) => {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return new Date(s);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
};

interface ActivityCreateScreenProps {
  route?: {
    params?: {
      id?: number;
    };
  };
  navigation: any;
}

const ActivityCreateScreen: React.FC<ActivityCreateScreenProps> = ({
  route,
  navigation,
}) => {
  const { user } = useAuth();
  const editingId = route?.params?.id;
  const queryClient = useQueryClient();

  const facultyComponent = user?.nstp_component;
  const [classId,setClassId]=useState<number|null>(null);
  const sectionsQuery=useQuery({queryKey:['activity-sections',user?.id],queryFn:async()=>{const response=await api.get('/activities/sections');return response.data.data as Array<{id:number;name:string;component_type:'cwts'|'rotc'|'lts'}>}});
  const sections=sectionsQuery.data??[];

  const resolvedDefaultComponent: "cwts" | "rotc" | "lts" =
    (facultyComponent as "cwts" | "rotc" | "lts") || "cwts";

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    component_type: resolvedDefaultComponent,
    start_datetime: "",
    end_datetime: "",
    venue: "",
    latitude: "",
    longitude: "",
    geofence_radius: "100",
    training_hours: "1",
    max_participants: "0",
  });

  const [showLocationFields, setShowLocationFields] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [tempLocation, setTempLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [isLoadingLocation, setIsLoadingLocation] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [searchText, setSearchText] = useState("");

  const cameraRef = useRef<CameraRef>(null);

  // Geofence radius in meters (live, used for the map circle)
  const radiusM = Math.max(10, parseInt(formData.geofence_radius) || 100);

  const circleGeoJSON = useMemo(
    () =>
      tempLocation
        ? circleFeature(tempLocation.lng, tempLocation.lat, radiusM)
        : null,
    [tempLocation, radiusM],
  );

  const RADIUS_PRESETS = [25, 50, 100, 150, 200, 300];

  const applyRadius = (value: number) => {
    const v = Math.max(10, Math.min(1000, Math.round(value)));
    setFormData((prev) => ({ ...prev, geofence_radius: String(v) }));
    if (tempLocation) {
      cameraRef.current?.flyTo({
        center: [tempLocation.lng, tempLocation.lat],
        zoom: zoomForRadius(v, tempLocation.lat, width),
        duration: 300,
      });
    }
  };

  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [tempStartDate, setTempStartDate] = useState(new Date());
  const [tempEndDate, setTempEndDate] = useState(new Date());
  const [mode, setMode] = useState<"date" | "time">("date");
  const [pickerType, setPickerType] = useState<"start" | "end">("start");

  useEffect(() => {
    if (formData.latitude && formData.longitude) {
      const lat = parseFloat(formData.latitude);
      const lng = parseFloat(formData.longitude);
      if (!isNaN(lat) && !isNaN(lng)) {
        setTempLocation({ lat, lng });
        setTimeout(() => {
          cameraRef.current?.flyTo({
            center: [lng, lat],
            zoom: 16,
            duration: 400,
          });
        }, 100);
      }
    }
  }, [formData.latitude, formData.longitude]);

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await api.post("/activities", data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "activities"] });
      Alert.alert("Success", "Activity created successfully!", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to create activity",
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      const response = await api.put(`/activities/${id}`, data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "activities"] });
      Alert.alert("Success", "Activity updated successfully!", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to update activity",
      );
    },
  });

  const validateNumericInput = (
    value: string,
    field: "training_hours" | "max_participants" | "geofence_radius",
  ) => {
    let cleaned = value.replace(/[^0-9.]/g, "");
    const decimalCount = (cleaned.match(/\./g) || []).length;
    if (decimalCount > 1) {
      cleaned = cleaned.replace(/\.(?=[^.]*$)/, "");
    }
    const numValue = parseFloat(cleaned);
    if (cleaned === "" || cleaned === "." || isNaN(numValue)) {
      if (field === "training_hours") return "1";
      if (field === "geofence_radius") return "100";
      return "0";
    }
    if (numValue < 0) {
      return field === "training_hours"
        ? "1"
        : field === "geofence_radius"
          ? "100"
          : "0";
    }
    if (field === "training_hours" && numValue === 0) return "1";
    if (field === "geofence_radius" && numValue < 10) return "10";
    return cleaned;
  };

  const handleTrainingHoursChange = (text: string) => {
    const validated = validateNumericInput(text, "training_hours");
    setFormData({ ...formData, training_hours: validated });
  };

  const handleMaxParticipantsChange = (text: string) => {
    const validated = validateNumericInput(text, "max_participants");
    setFormData({ ...formData, max_participants: validated });
  };

  const handleGeofenceRadiusChange = (text: string) => {
    const validated = validateNumericInput(text, "geofence_radius");
    setFormData({ ...formData, geofence_radius: validated });
  };

  const getCurrentLocation = async () => {
    try {
      setIsLoadingLocation(true);

      // Watches GPS up to 12s and keeps the most accurate reading
      const { position, accuracy } = await getBestPosition({
        targetAccuracy: 15,
        timeoutMs: 12000,
      });
      const { latitude, longitude } = position.coords;

      if ((position as any).mocked) {
        Alert.alert(
          "Mock Location Detected",
          "Turn off mock/fake GPS apps and try again.",
        );
        return;
      }

      setGpsAccuracy(accuracy);
      setTempLocation({ lat: latitude, lng: longitude });
      setShowMapPicker(true);

      setTimeout(() => {
        cameraRef.current?.flyTo({
          center: [longitude, latitude],
          zoom: zoomForRadius(radiusM, latitude, width),
          duration: 500,
        });
      }, 200);

      if (accuracy !== null && accuracy > 25) {
        Alert.alert(
          "Weak GPS Signal",
          `Accuracy is only about ±${Math.round(accuracy)} m. Drag the pin to the exact spot, or go outdoors and tap My Location again.`,
        );
      } else {
        Alert.alert(
          "Location Found",
          `Accuracy ±${Math.round(accuracy ?? 0)} m. Adjust the pin if needed, then tap Confirm.`,
        );
      }
    } catch (error: any) {
      Alert.alert(
        "Error",
        error?.message || "Failed to get your location. Please try again.",
      );
    } finally {
      setIsLoadingLocation(false);
    }
  };

  const searchLocation = (query?: string) => {
    if (!query || !query.trim()) return;

    setIsLoadingLocation(true);

    (async () => {
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
            query,
          )}&limit=5&countrycodes=ph`,
        );
        const data = await response.json();

        if (data.length > 0) {
          const result = data[0];
          const lat = parseFloat(result.lat);
          const lng = parseFloat(result.lon);

          setTempLocation({ lat, lng });
          setShowMapPicker(true);

          setTimeout(() => {
            cameraRef.current?.flyTo({
              center: [lng, lat],
              zoom: zoomForRadius(radiusM, lat, width),
              duration: 500,
            });
          }, 200);

          Alert.alert(
            "Location Found",
            `Location set to: ${result.display_name.split(",")[0]}`,
          );
        } else {
          Alert.alert(
            "Not Found",
            "No location found. Please try a different search.",
          );
        }
      } catch (error) {
        Alert.alert("Error", "Failed to search location. Please try again.");
      } finally {
        setIsLoadingLocation(false);
      }
    })();
  };

  const confirmLocation = () => {
    if (tempLocation) {
      setFormData({
        ...formData,
        latitude: tempLocation.lat.toString(),
        longitude: tempLocation.lng.toString(),
      });
      setShowMapPicker(false);
      Alert.alert("Success", "Location selected!");
    }
  };

  const handleMapPress = (e: any) => {
    const [longitude, latitude] = e.nativeEvent.lngLat;
    setGpsAccuracy(null);
    setTempLocation({ lat: latitude, lng: longitude });
  };

  const handleMarkerDragEnd = (e: any) => {
    const [longitude, latitude] = e.nativeEvent.lngLat;
    setTempLocation({ lat: latitude, lng: longitude });
  };

  const handleSubmit = () => {
    if (!formData.title.trim()) {
      Alert.alert("Error", "Please enter a title");
      return;
    }

    if (!formData.description.trim()) {
      Alert.alert("Error", "Please enter a description");
      return;
    }

    if (!formData.start_datetime) {
      Alert.alert("Error", "Please select start date and time");
      return;
    }

    if (!formData.end_datetime) {
      Alert.alert("Error", "Please select end date and time");
      return;
    }

    const startDate = parseLocalDateTime(formData.start_datetime);
    const endDate = parseLocalDateTime(formData.end_datetime);
    if (endDate <= startDate) {
      Alert.alert("Error", "End date must be after start date");
      return;
    }

    const trainingHours = parseInt(formData.training_hours);
    if (isNaN(trainingHours) || trainingHours <= 0) {
      Alert.alert("Error", "Training hours must be at least 1");
      return;
    }

    const maxParticipants = parseInt(formData.max_participants);
    if (isNaN(maxParticipants) || maxParticipants < 0) {
      Alert.alert("Error", "Max participants must be 0 or greater");
      return;
    }

    const geofenceRadius = parseInt(formData.geofence_radius);
    if (isNaN(geofenceRadius) || geofenceRadius < 10) {
      Alert.alert("Error", "Geofence radius must be at least 10 meters");
      return;
    }

    const resolvedComponent: "cwts" | "rotc" | "lts" =
      sections.find(s=>s.id===classId)?.component_type || formData.component_type;

    if(!classId){Alert.alert("Select a section", "Choose an active class assigned to you before saving.");return;}
    if (!resolvedComponent) {
      Alert.alert("Error", "Please select a component (CWTS, ROTC, or LTS)");
      return;
    }

    const payload = {
      ...formData,
      component_type: resolvedComponent,
      class_id: classId,
      training_hours: trainingHours,
      max_participants: maxParticipants,
      geofence_radius: geofenceRadius,
      latitude: formData.latitude ? parseFloat(formData.latitude) : null,
      longitude: formData.longitude ? parseFloat(formData.longitude) : null,
    };

    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const formatDateTime = (dateString: string) => {
    if (!dateString) return "";
    const date = parseLocalDateTime(dateString);
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const openDatePicker = (type: "start" | "end") => {
    setPickerType(type);
    setMode("date");

    if (type === "start") {
      setTempStartDate(
        formData.start_datetime
          ? parseLocalDateTime(formData.start_datetime)
          : new Date(),
      );
      setShowStartPicker(true);
    } else {
      setTempEndDate(
        formData.end_datetime ? parseLocalDateTime(formData.end_datetime) : new Date(),
      );
      setShowEndPicker(true);
    }
  };

  const handleDateConfirm = (event: any, selectedDate?: Date) => {
    if (event.type === "dismissed") {
      if (pickerType === "start") {
        setShowStartPicker(false);
      } else {
        setShowEndPicker(false);
      }
      return;
    }

    if (selectedDate) {
      if (pickerType === "start") {
        setTempStartDate(selectedDate);
        setMode("time");
      } else {
        setTempEndDate(selectedDate);
        setMode("time");
      }
    }
  };

  const onTimeChange = (event: any, selectedTime?: Date) => {
    if (event.type === "dismissed") {
      if (pickerType === "start") {
        setShowStartPicker(false);
      } else {
        setShowEndPicker(false);
      }
      return;
    }

    if (selectedTime) {
      if (pickerType === "start") {
        const finalDate = new Date(tempStartDate);
        finalDate.setHours(selectedTime.getHours());
        finalDate.setMinutes(selectedTime.getMinutes());
        finalDate.setSeconds(0);
        finalDate.setMilliseconds(0);

        const formatted = toLocalDateTimeString(finalDate);
        setFormData({ ...formData, start_datetime: formatted });
        setShowStartPicker(false);
      } else {
        const finalDate = new Date(tempEndDate);
        finalDate.setHours(selectedTime.getHours());
        finalDate.setMinutes(selectedTime.getMinutes());
        finalDate.setSeconds(0);
        finalDate.setMilliseconds(0);

        const formatted = toLocalDateTimeString(finalDate);
        setFormData({ ...formData, end_datetime: formatted });
        setShowEndPicker(false);
      }
    }
  };

  const componentLabel=(sections.find(s=>s.id===classId)?.component_type||formData.component_type).toUpperCase();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.overscroll} pointerEvents="none" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>
          {editingId ? "Edit activity" : "Create activity"}
        </Text>
        <Text style={styles.subtitle}>
          Fill in the details for your NSTP activity
        </Text>
      </View>

      <View style={{padding:16}}>
        <Text>Choose your class / section</Text>
        {sectionsQuery.isLoading && <ActivityIndicator />}
        {sectionsQuery.isError && <TouchableOpacity onPress={()=>sectionsQuery.refetch()}><Text>Could not load sections. Tap to retry.</Text></TouchableOpacity>}
        {sections.map(s=><TouchableOpacity key={s.id} onPress={()=>{setClassId(s.id);setFormData(prev=>({...prev,component_type:s.component_type}))}} style={{padding:12,marginTop:6,borderWidth:1,borderColor:classId===s.id?'#2563eb':'#cbd5e1',backgroundColor:classId===s.id?'#eff6ff':'white',borderRadius:8}}><Text>{s.name} · {s.component_type.toUpperCase()}{classId===s.id?' ✓':''}</Text></TouchableOpacity>)}
        {!sectionsQuery.isLoading && sections.length===0 && <Text>Ask the NSTP office to assign an active class to your account.</Text>}
      </View>
      {/* Form Card */}
      <View style={styles.formCard}>
        {/* Title */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            Title <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Enter activity title"
            placeholderTextColor={colors.gray[400]}
            value={formData.title}
            onChangeText={(text) => setFormData({ ...formData, title: text })}
          />
        </View>

        {/* Description */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            Description <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            placeholder="Describe the activity"
            placeholderTextColor={colors.gray[400]}
            value={formData.description}
            onChangeText={(text) =>
              setFormData({ ...formData, description: text })
            }
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />
        </View>

        {/* Component Type - Read-only */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Component type</Text>
          <View style={styles.componentDisplay}>
            <View style={styles.componentDisplayRow}>
              <Ionicons name="flag" size={18} color={colors.primary[600]} />
              <Text style={styles.componentDisplayText}>{componentLabel}</Text>
            </View>
            <Text style={styles.componentDisplaySubtext}>
              Based on your selected class section
            </Text>
          </View>
          <View style={styles.hintRow}>
            <Ionicons name="information-circle-outline" size={14} color={colors.gray[500]} />
            <Text style={styles.hintText}>
              "All components" is no longer allowed. Activities must belong to
              CWTS, ROTC, or LTS.
            </Text>
          </View>
        </View>

        {/* Start Date & Time */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            Start date & time <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity
            style={styles.datePickerButton}
            onPress={() => openDatePicker("start")}
            activeOpacity={0.85}
          >
            <Ionicons
              name="calendar-outline"
              size={20}
              color={colors.navy[600]}
            />
            <Text
              style={[
                styles.datePickerText,
                !formData.start_datetime && styles.datePickerPlaceholder,
              ]}
            >
              {formData.start_datetime
                ? formatDateTime(formData.start_datetime)
                : "Select start date & time"}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
          </TouchableOpacity>
        </View>

        {/* End Date & Time */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            End date & time <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity
            style={styles.datePickerButton}
            onPress={() => openDatePicker("end")}
            activeOpacity={0.85}
          >
            <Ionicons
              name="calendar-outline"
              size={20}
              color={colors.navy[600]}
            />
            <Text
              style={[
                styles.datePickerText,
                !formData.end_datetime && styles.datePickerPlaceholder,
              ]}
            >
              {formData.end_datetime
                ? formatDateTime(formData.end_datetime)
                : "Select end date & time"}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
          </TouchableOpacity>
        </View>

        {/* Venue */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Venue</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter activity venue"
            placeholderTextColor={colors.gray[400]}
            value={formData.venue}
            onChangeText={(text) => setFormData({ ...formData, venue: text })}
          />
        </View>

        {/* Training Hours */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            Training hours <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Enter training hours (min 1)"
            placeholderTextColor={colors.gray[400]}
            value={formData.training_hours}
            onChangeText={handleTrainingHoursChange}
            keyboardType="numeric"
          />
          <Text style={styles.hintText}>Minimum 1 hour</Text>
        </View>

        {/* Max Participants */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Max participants</Text>
          <TextInput
            style={styles.input}
            placeholder="0 = unlimited"
            placeholderTextColor={colors.gray[400]}
            value={formData.max_participants}
            onChangeText={handleMaxParticipantsChange}
            keyboardType="numeric"
          />
          <Text style={styles.hintText}>0 means unlimited participants</Text>
        </View>

        {/* Divider */}
        <View style={styles.divider} />

        {/* Location Section Header */}
        <TouchableOpacity
          style={styles.sectionHeader}
          onPress={() => setShowLocationFields(!showLocationFields)}
          activeOpacity={0.75}
        >
          <View style={styles.sectionHeaderLeft}>
            <View style={styles.sectionIconWrap}>
              <Ionicons name="location-outline" size={20} color={colors.navy[600]} />
            </View>
            <Text style={styles.sectionHeaderTitle}>Location settings</Text>
          </View>
          <Ionicons
            name={showLocationFields ? "chevron-up" : "chevron-down"}
            size={20}
            color={colors.gray[400]}
          />
        </TouchableOpacity>

        {showLocationFields && (
          <View style={styles.locationSection}>
            <View style={styles.locationInfo}>
              <Ionicons
                name="information-circle"
                size={16}
                color={colors.primary[600]}
              />
              <Text style={styles.locationInfoText}>
                Set the exact location of the activity venue. Students will be
                tracked based on their check-in location.
              </Text>
            </View>

            {formData.latitude && formData.longitude ? (
              <View style={styles.locationPreview}>
                <View style={styles.locationPreviewHeader}>
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={colors.green[500]}
                  />
                  <Text style={styles.locationPreviewTitle}>Location set</Text>
                </View>
                <Text style={styles.locationPreviewText}>
                  Lat: {parseFloat(formData.latitude).toFixed(6)}, Lng:{" "}
                  {parseFloat(formData.longitude).toFixed(6)}
                </Text>
                <Text style={styles.locationPreviewText}>
                  Geofence: {formData.geofence_radius || 100}m
                </Text>
              </View>
            ) : (
              <View style={styles.noLocationMessage}>
                <Ionicons
                  name="location-outline"
                  size={24}
                  color={colors.gray[400]}
                />
                <Text style={styles.noLocationText}>No location set yet</Text>
              </View>
            )}

            <View style={styles.locationButtons}>
              <TouchableOpacity
                style={[styles.locationButton, styles.searchLocationButton]}
                onPress={() => setShowSearch(true)}
                disabled={isLoadingLocation}
                activeOpacity={0.85}
              >
                <Ionicons name="search-outline" size={20} color="#FFFFFF" />
                <Text style={styles.locationButtonText}>Search</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.locationButton, styles.currentLocationButton]}
                onPress={getCurrentLocation}
                disabled={isLoadingLocation}
                activeOpacity={0.85}
              >
                {isLoadingLocation ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons
                      name="locate-outline"
                      size={20}
                      color="#FFFFFF"
                    />
                    <Text style={styles.locationButtonText}>My Location</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.locationButtons}>
              <TouchableOpacity
                style={[styles.locationButton, styles.mapPickerButton]}
                onPress={() => {
                  if (tempLocation) {
                    setShowMapPicker(true);
                  } else {
                    Alert.alert(
                      "No Location",
                      "Please search or get your location first",
                    );
                  }
                }}
                activeOpacity={0.85}
              >
                <Ionicons name="map-outline" size={20} color="#FFFFFF" />
                <Text style={styles.locationButtonText}>Open Map</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.locationButton, styles.clearLocationButton]}
                onPress={() => {
                  setFormData({
                    ...formData,
                    latitude: "",
                    longitude: "",
                  });
                  setTempLocation(null);
                  Alert.alert("Location Cleared", "Location has been removed.");
                }}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="close-circle-outline"
                  size={20}
                  color="#FFFFFF"
                />
                <Text style={styles.locationButtonText}>Clear</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                Geofence radius (meters)
              </Text>
              <View style={styles.radiusContainer}>
                <TextInput
                  style={[styles.input, styles.radiusInput]}
                  placeholder="100"
                  placeholderTextColor={colors.gray[400]}
                  value={formData.geofence_radius}
                  onChangeText={handleGeofenceRadiusChange}
                  keyboardType="numeric"
                />
                <View style={styles.radiusUnitWrap}>
                  <Text style={styles.radiusUnit}>m</Text>
                </View>
              </View>
              <View style={styles.sliderContainer}>
                <Text style={styles.sliderLabel}>10m</Text>
                <View style={styles.sliderTrack}>
                  <View
                    style={[
                      styles.sliderFill,
                      {
                        width: `${Math.min(
                          ((parseInt(formData.geofence_radius) || 100) - 10) /
                            490 *
                            100,
                          100,
                        )}%`,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.sliderLabel}>500m</Text>
              </View>
              <Text style={styles.hintText}>
                {formData.geofence_radius || 100}m radius
              </Text>
            </View>
          </View>
        )}
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionButton, styles.cancelButton]}
          onPress={() => navigation.goBack()}
          activeOpacity={0.85}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, styles.submitButton]}
          onPress={handleSubmit}
          disabled={createMutation.isPending || updateMutation.isPending}
          activeOpacity={0.85}
        >
          {createMutation.isPending || updateMutation.isPending ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <Ionicons
                name={editingId ? "checkmark" : "add-circle-outline"}
                size={20}
                color="#FFFFFF"
              />
              <Text style={styles.submitButtonText}>
                {editingId ? "Update activity" : "Create activity"}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* MAP PICKER MODAL */}
      <Modal
        visible={showMapPicker}
        animationType="slide"
        onRequestClose={() => setShowMapPicker(false)}
      >
        <View style={styles.mapModalContainer}>
          <View style={styles.mapModalHeader}>
            <Text style={styles.mapModalTitle}>Select location</Text>
            <TouchableOpacity onPress={() => setShowMapPicker(false)}>
              <Ionicons name="close" size={26} color={colors.gray[400]} />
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
                zoom: 15,
              }}
            />

            <UserLocation animated accuracy />

            {/* Geofence radius circle */}
            {circleGeoJSON && (
              <GeoJSONSource id="geofence-circle" data={circleGeoJSON as any}>
                <Layer
                  id="geofence-fill"
                  type="fill"
                  paint={{
                    "fill-color": "#2563EB",
                    "fill-opacity": 0.18,
                  }}
                />
                <Layer
                  id="geofence-outline"
                  type="line"
                  paint={{
                    "line-color": "#1D4ED8",
                    "line-width": 2.5,
                    "line-dasharray": [2, 1.5],
                  }}
                />
              </GeoJSONSource>
            )}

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
            <View style={styles.radiusHeaderRow}>
              <Text style={styles.radiusLabel}>Geofence radius</Text>
              <Text style={styles.radiusValue}>
                {radiusM} m ({radiusM * 2} m wide)
              </Text>
            </View>
            <View style={styles.radiusStepperRow}>
              <TouchableOpacity
                style={styles.radiusStepBtn}
                onPress={() => applyRadius(radiusM - 10)}
                activeOpacity={0.8}
              >
                <Ionicons name="remove" size={20} color={colors.navy[600]} />
              </TouchableOpacity>
              <View style={styles.radiusChips}>
                {RADIUS_PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[
                      styles.radiusChip,
                      radiusM === p && styles.radiusChipActive,
                    ]}
                    onPress={() => applyRadius(p)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.radiusChipText,
                        radiusM === p && styles.radiusChipTextActive,
                      ]}
                    >
                      {p}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                style={styles.radiusStepBtn}
                onPress={() => applyRadius(radiusM + 10)}
                activeOpacity={0.8}
              >
                <Ionicons name="add" size={20} color={colors.navy[600]} />
              </TouchableOpacity>
            </View>
            {gpsAccuracy !== null && (
              <Text
                style={[
                  styles.gpsAccuracyText,
                  gpsAccuracy > 25 && { color: colors.red[500] },
                ]}
              >
                GPS accuracy: ±{Math.round(gpsAccuracy)} m
                {gpsAccuracy > 25 ? " (weak, verify the pin)" : " (good)"}
              </Text>
            )}
            {tempLocation && (
              <Text style={styles.mapModalInfoText}>
                Lat: {tempLocation.lat.toFixed(6)}, Lng:{" "}
                {tempLocation.lng.toFixed(6)}
              </Text>
            )}
            <View style={styles.mapModalButtons}>
              <TouchableOpacity
                style={[styles.mapModalButton, styles.mapModalCancel]}
                onPress={() => setShowMapPicker(false)}
                activeOpacity={0.85}
              >
                <Text style={styles.mapModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapModalButton, styles.mapModalConfirm]}
                onPress={confirmLocation}
                activeOpacity={0.85}
              >
                <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                <Text style={styles.mapModalConfirmText}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* SEARCH LOCATION MODAL (works on Android + iOS) */}
      <Modal
        visible={showSearch}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSearch(false)}
      >
        <View style={styles.searchBackdrop}>
          <View style={styles.searchCard}>
            <Text style={styles.searchTitle}>Search location</Text>
            <Text style={styles.searchSubtitle}>
              Enter a place name in the Philippines
            </Text>
            <TextInput
              style={styles.searchInput}
              value={searchText}
              onChangeText={setSearchText}
              placeholder="e.g. Xavier University Gym"
              placeholderTextColor={colors.gray[400]}
              autoFocus
              returnKeyType="search"
              onSubmitEditing={() => {
                setShowSearch(false);
                searchLocation(searchText);
              }}
            />
            <View style={styles.mapModalButtons}>
              <TouchableOpacity
                style={[styles.mapModalButton, styles.mapModalCancel]}
                onPress={() => setShowSearch(false)}
                activeOpacity={0.85}
              >
                <Text style={styles.mapModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapModalButton, styles.mapModalConfirm]}
                onPress={() => {
                  setShowSearch(false);
                  searchLocation(searchText);
                }}
                activeOpacity={0.85}
              >
                <Ionicons name="search" size={18} color="#FFFFFF" />
                <Text style={styles.mapModalConfirmText}>Search</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* DateTimePicker Modals */}
      {showStartPicker && (
        <DateTimePicker
          testID="startDateTimePicker"
          value={tempStartDate}
          mode={mode}
          is24Hour={false}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={mode === "date" ? handleDateConfirm : onTimeChange}
          minimumDate={new Date()}
        />
      )}

      {showEndPicker && (
        <DateTimePicker
          testID="endDateTimePicker"
          value={tempEndDate}
          mode={mode}
          is24Hour={false}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={mode === "date" ? handleDateConfirm : onTimeChange}
          minimumDate={
            formData.start_datetime
              ? parseLocalDateTime(formData.start_datetime)
              : new Date()
          }
        />
      )}
    </ScrollView>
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

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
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

  /* Form Card */
  formCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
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
  textarea: {
    minHeight: 110,
    textAlignVertical: "top",
    paddingTop: spacing.sm + 2,
  },

  /* Component display */
  componentDisplay: {
    backgroundColor: colors.primary[50],
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary[100],
  },
  componentDisplayRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  componentDisplayText: {
    ...typography.h3,
    fontWeight: "700",
    color: colors.navy[900],
    fontSize: 16,
  },
  componentDisplaySubtext: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: 4,
    fontSize: 12,
  },
  hintRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: spacing.sm,
  },
  hintText: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: 2,
    fontSize: 12,
    flex: 1,
  },

  /* Date picker */
  datePickerButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 50,
    backgroundColor: "#FFFFFF",
  },
  datePickerText: {
    ...typography.body,
    color: colors.navy[900],
    flex: 1,
  },
  datePickerPlaceholder: { color: colors.gray[400] },

  /* Divider */
  divider: {
    height: 1,
    backgroundColor: colors.gray[200],
    marginVertical: spacing.md,
  },

  /* Section header */
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  sectionHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  sectionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.gold[50],
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeaderTitle: {
    ...typography.body,
    fontWeight: "700",
    color: colors.navy[900],
  },

  /* Location section */
  locationSection: { paddingTop: spacing.sm },
  locationInfo: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.primary[50],
    padding: spacing.sm + 2,
    borderRadius: 12,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary[100],
  },
  locationInfoText: {
    ...typography.caption,
    color: colors.primary[700],
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  locationPreview: {
    backgroundColor: colors.green[50],
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.green[200],
    marginBottom: spacing.sm,
  },
  locationPreviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: 6,
  },
  locationPreviewTitle: {
    ...typography.bodySmall,
    fontWeight: "700",
    color: colors.green[700],
  },
  locationPreviewText: {
    ...typography.caption,
    color: colors.green[700],
    fontSize: 12,
  },
  noLocationMessage: {
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: colors.gray[50],
    borderRadius: 14,
    marginBottom: spacing.sm,
  },
  noLocationText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: spacing.xs,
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
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderRadius: 12,
    minHeight: 48,
  },
  searchLocationButton: { backgroundColor: colors.primary[500] },
  currentLocationButton: { backgroundColor: colors.navy[600] },
  mapPickerButton: { backgroundColor: colors.gold[500] },
  clearLocationButton: { backgroundColor: colors.red[500] },
  locationButtonText: {
    ...typography.bodySmall,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
  },

  /* Radius */
  radiusContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  radiusInput: { flex: 1 },
  radiusUnitWrap: {
    width: 44,
    height: 50,
    borderRadius: 12,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  radiusUnit: {
    ...typography.body,
    color: colors.gray[700],
    fontWeight: "700",
  },
  sliderContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: 8,
  },
  sliderLabel: {
    ...typography.caption,
    color: colors.gray[400],
    fontSize: 11,
  },
  sliderTrack: {
    flex: 1,
    height: 4,
    backgroundColor: colors.gray[200],
    borderRadius: 2,
    overflow: "hidden",
  },
  sliderFill: {
    height: "100%",
    backgroundColor: colors.primary[500],
    borderRadius: 2,
  },

  /* Actions */
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: spacing.md,
    borderRadius: 14,
    minHeight: 52,
  },
  cancelButton: { backgroundColor: colors.gray[100] },
  cancelButtonText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
  submitButton: { backgroundColor: colors.navy[600], flex: 2 },
  submitButtonText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },

  /* Map Modal */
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
  radiusHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  radiusLabel: { ...typography.body, fontWeight: "600", color: colors.navy[900] },
  radiusValue: { ...typography.body, fontWeight: "700", color: "#1D4ED8" },
  radiusStepperRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  radiusStepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  radiusChips: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  radiusChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: colors.gray[100],
  },
  radiusChipActive: { backgroundColor: "#2563EB" },
  radiusChipText: { fontSize: 12, fontWeight: "600", color: colors.navy[700] },
  radiusChipTextActive: { color: "#FFFFFF" },
  gpsAccuracyText: {
    fontSize: 12,
    color: colors.navy[600],
    marginBottom: spacing.xs,
  },
  searchBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: spacing.lg,
  },
  searchCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  searchTitle: { ...typography.h3, color: colors.navy[900] },
  searchSubtitle: { ...typography.body, color: colors.gray[500] },
  searchInput: {
    borderWidth: 1,
    borderColor: colors.gray[300],
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.navy[900],
  },
  mapModalFooter: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
    backgroundColor: "#FFFFFF",
  },
  mapModalInfoText: {
    ...typography.caption,
    color: colors.gray[600],
    textAlign: "center",
    marginBottom: spacing.sm,
    fontSize: 12,
  },
  mapModalButtons: { flexDirection: "row", gap: spacing.sm },
  mapModalButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.md,
    borderRadius: 12,
    minHeight: 50,
  },
  mapModalCancel: { backgroundColor: colors.gray[100] },
  mapModalCancelText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
  mapModalConfirm: { backgroundColor: colors.primary[500] },
  mapModalConfirmText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
  },
});

export default ActivityCreateScreen;