// src/components/navigation/FacultyNavigator.tsx
import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";
import { StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { colors } from "../../styles";

// Faculty Screens
import DashboardScreen from "../../screens/faculty/DashboardScreen";
import StudentsScreen from "../../screens/faculty/StudentsScreen";
import ClassesScreen from "../../screens/faculty/ClassesScreen";
import ClassDetailScreen from "../../screens/faculty/ClassDetailScreen";
import MaterialsScreen from "../../screens/faculty/MaterialsScreen";
import MaterialUploadScreen from "../../screens/faculty/MaterialUploadScreen";
import BulletinCreateScreen from "../../screens/faculty/BulletinCreateScreen";
import ActivitiesScreen from "../../screens/faculty/ActivitiesScreen";
import ActivityCreateScreen from "../../screens/faculty/ActivityCreateScreen";
import ActivityDetailScreen from "../../screens/faculty/ActivityDetailScreen";

// Attendance screens
import AttendanceSessionScreen from "../../screens/faculty/AttendanceSessionScreen";
import AttendanceLogsScreen from "../../screens/faculty/AttendanceLogsScreen";

// Shared Screens
import BulletinBoardScreen from "../../screens/shared/BulletinBoardScreen";
import BulletinDetailScreen from "../../screens/shared/BulletinDetailScreen";
import NotificationsScreen from "../../screens/shared/NotificationsScreen";
import ProfileScreen from "../../screens/shared/ProfileScreen";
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

const FacultyNavigator = () => {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" backgroundColor={colors.navy[600]} />
      <Stack.Navigator
        screenOptions={{
          headerStyle: {
            backgroundColor: "#FFFFFF",
            shadowColor: colors.gray[200],
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.1,
            elevation: 2,
          },
          headerTitleStyle: {
            fontWeight: "600",
            color: colors.navy[900],
          },
          headerBackTitle: "Back",
          headerTintColor: colors.navy[600],
        }}
      >
        <Stack.Screen
          name="Main"
          component={TabNavigator}
          options={{ headerShown: false }}
        />

        {/* Students */}
        <Stack.Screen
          name="Students"
          component={StudentsScreen}
          options={{ title: "Students", headerShown: false }}
        />

        {/* Classes */}
        <Stack.Screen
          name="ClassDetail"
          component={ClassDetailScreen}
          options={{ title: "Class Details", headerShown: false }}
        />

        {/* Learning Materials */}
        <Stack.Screen
          name="Materials"
          component={MaterialsScreen}
          options={{ title: "Learning Materials", headerShown: false }}
        />
        <Stack.Screen
          name="MaterialUpload"
          component={MaterialUploadScreen as React.ComponentType<any>}
          options={{ title: "Upload Material", headerShown: false }}
        />

        {/* Bulletin */}
        <Stack.Screen
          name="BulletinBoard"
          component={BulletinBoardScreen}
          options={{ title: "Bulletin Board", headerShown: false }}
        />
        <Stack.Screen
          name="BulletinDetail"
          component={BulletinDetailScreen}
          options={{ title: "Bulletin", headerShown: false }}
        />
        <Stack.Screen
          name="CreateBulletin"
          component={BulletinCreateScreen}
          options={{ title: "Create Bulletin", headerShown: false }}
        />

        {/* Activities */}
        <Stack.Screen
          name="Activities"
          component={ActivitiesScreen}
          options={{ title: "Activities" }}
        />
        <Stack.Screen
          name="ActivityCreate"
          component={ActivityCreateScreen}
          options={{ title: "Create Activity", headerShown: false }}
        />
        <Stack.Screen
          name="ActivityDetail"
          component={ActivityDetailScreen}
          options={{ title: "Activity Details", headerShown: false }}
        />

        {/* Attendance */}
        <Stack.Screen
          name="AttendanceSession"
          component={AttendanceSessionScreen}
          options={{ title: "Attendance Sessions", headerShown: false }}
        />
        <Stack.Screen
          name="AttendanceLogs"
          component={AttendanceLogsScreen}
          options={{ title: "Attendance Logs", headerShown: false }}
        />

        {/* Settings */}
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: "Settings", headerShown: false }}
        />
        <Stack.Screen
  name="ChangePassword"
  component={ChangePasswordScreen}
  options={{ title: "Change Password", headerShown: false }}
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

export default FacultyNavigator;
