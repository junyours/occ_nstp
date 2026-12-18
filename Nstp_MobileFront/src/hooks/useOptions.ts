// src/hooks/useOptions.ts (Mobile)

import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";

export const OPTIONS_KEYS = {
  COURSES: ["options", "courses"],
  SECTIONS: ["options", "sections"],
  YEAR_LEVELS: ["options", "year-levels"],
  COMPONENTS: ["options", "components"],
};

export function useCourses() {
  const query = useQuery<string[]>({
    queryKey: OPTIONS_KEYS.COURSES,
    queryFn: async () => {
      console.log("📚 Fetching courses...");
      try {
        const response = await api.get("/options/courses");
        console.log("✅ Courses response:", response.data);
        // Handle different response structures
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error("❌ Error fetching courses:", error);
        return [];
      }
    },
    staleTime: 3600000,
    placeholderData: [],
  });

  return {
    data: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useSections() {
  const query = useQuery<string[]>({
    queryKey: OPTIONS_KEYS.SECTIONS,
    queryFn: async () => {
      console.log("📚 Fetching sections...");
      try {
        const response = await api.get("/options/sections");
        console.log("✅ Sections response:", response.data);
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error("❌ Error fetching sections:", error);
        return [];
      }
    },
    staleTime: 3600000,
    placeholderData: [],
  });

  return {
    data: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useYearLevels() {
  const query = useQuery<number[]>({
    queryKey: OPTIONS_KEYS.YEAR_LEVELS,
    queryFn: async () => {
      console.log("📚 Fetching year levels...");
      try {
        const response = await api.get("/options/year-levels");
        console.log("✅ Year levels response:", response.data);
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error("❌ Error fetching year levels:", error);
        return [];
      }
    },
    staleTime: 3600000,
    placeholderData: [],
  });

  return {
    data: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useComponents() {
  const query = useQuery<Array<{ value: string; label: string }>>({
    queryKey: OPTIONS_KEYS.COMPONENTS,
    queryFn: async () => {
      console.log("📚 Fetching components...");
      try {
        const response = await api.get("/options/components");
        console.log("✅ Components response:", response.data);
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error("❌ Error fetching components:", error);
        return [];
      }
    },
    staleTime: 3600000,
    placeholderData: [],
  });

  return {
    data: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useClasses() {
  const query = useQuery<Array<{ id: number; name: string; component_type: string }>>({
    queryKey: ["options", "classes"],
    queryFn: async () => {
      console.log("📚 Fetching classes...");
      try {
        const response = await api.get("/faculty/classes");
        console.log("✅ Classes response:", response.data);
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error("❌ Error fetching classes:", error);
        return [];
      }
    },
    staleTime: 3600000,
    placeholderData: [],
  });

  return {
    data: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}