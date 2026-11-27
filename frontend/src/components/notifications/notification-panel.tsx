import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { io, Socket } from 'socket.io-client'
import { notificationsService, type AppNotification } from '@/services/notifications.service'
import { useToast } from '@/components/ui/toast'
import { config as appConfig } from '@/config'
import { cn } from '@/lib/utils'
import {
  Bell, CheckSquare, Flame, Info, Check, Trash2, X
} from 'lucide-react'

export function NotificationPanel() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { addToast } = useToast()

  const [isOpen, setIsOpen] = useState(false)
  const [filterType, setFilterType] = useState<string>('all')

  // Fetch notifications
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsService.getNotifications(),
  })

  const notifications = (data?.notifications || []).filter((n) => n.type !== 'mail')
  const unreadCount = notifications.filter((n) => !n.isRead).length

  // Mutations
  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsService.markAsRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationsService.markAllAsRead(),
    onSuccess: () => {
      addToast('All notifications marked as read')
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  const clearAllMutation = useMutation({
    mutationFn: () => notificationsService.clearAll(),
    onSuccess: () => {
      addToast('Notifications cleared')
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  // Socket.io Client Setup
  useEffect(() => {
    const token = localStorage.getItem(appConfig.auth.tokenKey)
    if (!token) return

    const backendPort = import.meta.env.VITE_BACKEND_PORT || '5001'
    const socketUrl = import.meta.env.VITE_SOCKET_URL || `${window.location.protocol}//${window.location.hostname}:${backendPort}`

    const socket: Socket = io(socketUrl, {
      auth: { token },
      transports: ['polling', 'websocket'],
      reconnectionAttempts: 5,
    })

    socket.on('new_notification', (newNotif: AppNotification) => {
      if (newNotif.type === 'mail') return
      addToast(newNotif.title)
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    })

    return () => {
      socket.disconnect()
    }
  }, [queryClient, addToast])

  const filteredNotifications = notifications.filter((n) => {
    if (filterType === 'all') return true
    return n.type === filterType
  })

  const handleNotificationClick = (notif: AppNotification) => {
    if (!notif.isRead) {
      markReadMutation.mutate(notif.id)
    }
    if (notif.link) {
      navigate(notif.link)
      setIsOpen(false)
    }
  }

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'task':
        return <CheckSquare className="size-3.5 text-emerald-400 shrink-0" />
      case 'habit':
        return <Flame className="size-3.5 text-amber-400 shrink-0" />
      default:
        return <Info className="size-3.5 text-accent shrink-0" />
    }
  }

  return (
    <div className="relative">
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative size-8 flex items-center justify-center text-base-400 hover:text-base-100 hover:bg-base-800/80 rounded-xl transition-colors cursor-pointer"
        title="Notifications"
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent animate-pulse" />
        )}
      </button>

      {/* Notification Dropdown / Panel */}
      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 mt-2 z-50 w-80 md:w-96 bg-surface/95 backdrop-blur-md border border-base-800/80 rounded-2xl shadow-2xl flex flex-col text-xs overflow-hidden">
            {/* Header */}
            <div className="px-4 py-3 border-b border-base-800/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[13px] text-base-100">Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-accent-muted text-accent font-medium text-[10px]">
                    {unreadCount} new
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllReadMutation.mutate()}
                    className="p-1.5 rounded-lg text-base-400 hover:text-accent hover:bg-base-800/60 transition-colors cursor-pointer"
                    title="Mark all as read"
                  >
                    <Check className="size-3.5" />
                  </button>
                )}
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearAllMutation.mutate()}
                    className="p-1.5 rounded-lg text-base-400 hover:text-rose-400 hover:bg-base-800/60 transition-colors cursor-pointer"
                    title="Clear all"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg text-base-500 hover:text-base-200 hover:bg-base-800/60 transition-colors cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex border-b border-base-800/70 bg-base-950/30 p-1.5 gap-1 text-[11px]">
              {['all', 'task', 'habit'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={cn(
                    'flex-1 py-1.5 rounded-xl capitalize font-medium transition-colors text-center cursor-pointer',
                    filterType === t
                      ? 'bg-accent-muted text-accent border border-accent/25'
                      : 'text-base-400 hover:text-base-200 hover:bg-base-800/40 border border-transparent'
                  )}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* List */}
            <div className="max-h-80 overflow-y-auto divide-y divide-base-800/50">
              {filteredNotifications.length === 0 ? (
                <div className="p-8 text-center text-base-500 space-y-2">
                  <Bell className="size-6 mx-auto text-base-700" />
                  <div className="text-[12px]">No notifications</div>
                </div>
              ) : (
                filteredNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={cn(
                      'p-3.5 cursor-pointer transition-colors flex items-start gap-3 hover:bg-base-900/50',
                      !notif.isRead && 'bg-accent-muted/15'
                    )}
                  >
                    <div className="mt-0.5">{getNotifIcon(notif.type)}</div>
                    <div className="flex-1 space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('font-medium text-[12px] truncate', notif.isRead ? 'text-base-300' : 'text-base-100')}>
                          {notif.title}
                        </span>
                        <span className="text-[10px] text-base-500 shrink-0">
                          {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-[11px] text-base-400 line-clamp-2 leading-relaxed">{notif.message}</p>
                    </div>
                    {!notif.isRead && <span className="size-1.5 rounded-full bg-accent shrink-0 mt-1.5" />}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
