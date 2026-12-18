import React, { createContext, useContext, useEffect } from 'react';
import { AppState } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import type { Notification } from '../types';

interface NotificationContextType {
  notifications: Notification[]; unreadCount: number; isLoading: boolean;
  fetchNotifications: () => Promise<void>; markAsRead: (id: number) => Promise<void>;
  markAllAsRead: () => Promise<void>; registerPushToken: () => Promise<void>; isPushSupported: boolean;
}
const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['notifications', user?.id], enabled: isAuthenticated && !!user,
    queryFn: async ({signal}) => (await api.get('/notifications', {signal})).data as {data: Notification[]; unread_count: number},
    refetchInterval: 30000, refetchIntervalInBackground: false });
  const refresh = async () => { await client.invalidateQueries({queryKey:['notifications',user?.id]}); await client.invalidateQueries({queryKey:['notification-page',user?.id]}); };
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => { if (state === 'active' && isAuthenticated) void refresh(); });
    return () => listener.remove();
  }, [user?.id, isAuthenticated]);
  const markAsRead = async (id: number) => { await api.post(`/notifications/${id}/read`); await refresh(); };
  const markAllAsRead = async () => { await api.post('/notifications/read-all'); await refresh(); };
  return <NotificationContext.Provider value={{notifications: query.data?.data ?? [], unreadCount: query.data?.unread_count ?? 0,
    isLoading:query.isLoading, fetchNotifications:refresh, markAsRead, markAllAsRead,
    isPushSupported:false, registerPushToken:async()=>{}}}>{children}</NotificationContext.Provider>;
}
export function useNotifications() {
  const context=useContext(NotificationContext);
  if (!context) throw new Error('NotificationProvider is required.');
  return context;
}
