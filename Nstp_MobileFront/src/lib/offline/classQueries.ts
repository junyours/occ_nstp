// src/lib/offline/classQueries.ts
// Shared query definitions so ClassesScreen can prefetch exactly what ClassDetailScreen reads.
import { api } from "../../api/client";

export const classDetailQuery = (id: number | string, userId?: number | string) => ({
  queryKey: ["student", userId, "class", id] as const,
  queryFn: async () => {
    const response = await api.get(`/student/classes/${id}`);
    return response.data.data;
  },
});