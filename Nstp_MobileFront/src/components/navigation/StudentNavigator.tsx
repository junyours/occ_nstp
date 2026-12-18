// src/components/navigation/StudentNavigator.tsx
import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";
import { StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { colors } from "../../styles";

// Student Screens
import DashboardScreen from "../../screens/student/DashboardScreen";
import DocumentsScreen from "../../screens/student/DocumentsScreen";
import DocumentUploadScreen from "../../screens/student/DocumentUploadScreen";
import StatusScreen from "../../screens/student/StatusScreen";
import ActivitiesScreen from "../../screens/student/ActivitiesScreen";
import ActivityDetailScreen from "../../screens/student/ActivityDetailScreen";
import FaceRegistrationScreen from "../../screens/student/FaceRegistrationScreen";
import CertificatesScreen from "../../screens/student/CertificatesScreen";
import CertificateDetailScreen from "../../screens/student/CertificateDetailScreen";
import ComponentChangeScreen from "../../screens/student/ComponentChangeScreen";
import ClassesScreen from "../../screens/student/ClassesScreen";
import ClassDetailScreen from "../../screens/student/ClassDetailScreen";
import ClassMaterialsScreen from "../../screens/student/ClassMaterialsScreen";

// Shared Screens
import NotificationsScreen from "../../screens/shared/NotificationsScreen";
import ProfileScreen from "../../screens/shared/ProfileScreen";
import BulletinBoardScreen from "../../screens/shared/BulletinBoardScreen";
import BulletinDetailScreen from "../../screens/shared/BulletinDetailScreen";
import SettingsScreen from "../../screens/shared/SettingsScreen";
import PrivacyPolicyScreen from "../../screens/shared/PrivacyPolicyScreen";
import HelpSupportScreen from "../../screens/shared/HelpSupportScreen";
import AboutScreen from "../../screens/shared/AboutScreen";
import ChangePasswordScreen from "../../screens/profile/ChangePasswordScreen";

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

const TabNavigator = () => {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.gold[500],
        tabBarInactiveTintColor: colors.gray[400],
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopWidth: 1,
          borderTopColor: colors.gray[200],
          paddingBottom: 4,
          paddingTop: 4,
          height: 60,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "500",
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={DashboardScreen}
        options={{
          tabBarIcon: ({ focused }) => (
            <Text style={{ fontSize: 24, opacity: focused ? 1 : 0.5 }}>🏠</Text>
          ),
        }}
      />
      <Tab.Screen
        name="Classes"
        component={ClassesScreen}
        options={{
          tabBarIcon: ({ focused }) => (
            <Text style={{ fontSize: 24, opacity: focused ? 1 : 0.5 }}>📚</Text>
          ),
        }}
      />
      <Tab.Screen
        name="Activities"
        component={ActivitiesScreen}
        options={{
          tabBarIcon: ({ focused }) => (
            <Text style={{ fontSize: 24, opacity: focused ? 1 : 0.5 }}>📅</Text>
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarIcon: ({ focused }) => (
            <Text style={{ fontSize: 24, opacity: focused ? 1 : 0.5 }}>👤</Text>
          ),
        }}
      />
    </Tab.Navigator>
  );
};

const StudentNavigator = () => {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" backgroundColor={colors.navy[600]} />
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
        }}
      >
        <Stack.Screen
          name="Main"
          component={TabNavigator}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="DocumentUpload"
          component={DocumentUploadScreen}
          options={{ title: "Upload Document" }}
        />
        <Stack.Screen
          name="Status"
          component={StatusScreen}
          options={{ title: "My Status" }}
        />
        <Stack.Screen
          name="ActivityDetail"
          component={ActivityDetailScreen}
          options={{ title: "Activity Details" }}
        />
        <Stack.Screen
          name="FaceRegistration"
          component={FaceRegistrationScreen}
          options={{ title: "Face Registration" }}
        />
        <Stack.Screen
          name="Certificates"
          component={CertificatesScreen}
          options={{ title: "My Certificates" }}
        />
        <Stack.Screen
          name="CertificateDetail"
          component={CertificateDetailScreen}
          options={{ title: "Certificate" }}
        />
        <Stack.Screen
          name="ComponentChange"
          component={ComponentChangeScreen}
          options={{ title: "Change Component" }}
        />
        <Stack.Screen
          name="Classes"
          component={ClassesScreen}
          options={{ title: "My Classes" }}
        />
        <Stack.Screen
  name="ChangePassword"
  component={ChangePasswordScreen}
  options={{ title: "Change Password", headerShown: false }}
/>
        <Stack.Screen
          name="ClassDetail"
          component={ClassDetailScreen}
          options={{ title: "Class Info" }}
        />
        <Stack.Screen
          name="Documents"
          component={DocumentsScreen}
          options={{ title: "My Documents" }}
        />
        <Stack.Screen
          name="ClassMaterials"
          component={ClassMaterialsScreen}
          options={{ title: "Class Materials" }}
        />
        <Stack.Screen
          name="BulletinBoard"
          component={BulletinBoardScreen}
          options={{ title: "Bulletin Board" }}
        />
        <Stack.Screen
          name="BulletinDetail"
          component={BulletinDetailScreen}
          options={{ title: "Bulletin" }}
        />
        <Stack.Screen
  name="Settings"
  component={SettingsScreen}
  options={{ title: "Settings", headerShown: false }}
/>
<Stack.Screen
  name="PrivacyPolicy"
  component={PrivacyPolicyScreen}
  options={{ title: "Privacy Policy", headerShown: false }}
/>
<Stack.Screen
  name="HelpSupport"
  component={HelpSupportScreen}
  options={{ title: "Help & Support", headerShown: false }}
/>
<Stack.Screen
  name="About"
  component={AboutScreen}
  options={{ title: "About", headerShown: false }}
/>
        <Stack.Screen name="Notifications" component={NotificationsScreen} options={{headerShown: false}} />
      </Stack.Navigator>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.navy[600],
  },
});

export default StudentNavigator;
