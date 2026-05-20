export type UserRole = 'admin' | 'ngo' | 'analyst'

export type SidebarItem = {
  label: string
  icon: string
  to: string
}

export const roleLabels: Record<UserRole, string> = {
  admin: 'Admin',
  ngo: 'NGO',
  analyst: 'Analyst',
}

const rolePermissions: Record<UserRole, string[]> = {
  admin: [
    'dashboard:view',
    'maps:view',
    'hospitals:view',
    'insights:view',
    'settings:view',
    'upload:approve',
    'upload:history:view',
    'notifications:view',
    'search:global',
  ],
  ngo: [
    'dashboard:view',
    'maps:view',
    'hospitals:view',
    'insights:view',
    'settings:view',
    'upload:create',
    'upload:history:view',
    'notifications:view',
    'search:global',
  ],
  analyst: ['dashboard:view', 'maps:view', 'hospitals:view', 'insights:view', 'settings:view', 'notifications:view', 'search:global'],
}

export function normalizeRole(value?: string | null): UserRole {
  const normalized = value?.trim().toLowerCase()
  if (normalized === 'admin') return 'admin'
  if (normalized === 'analyst') return 'analyst'
  return 'ngo'
}

export function getDefaultPermissions(role: UserRole) {
  return rolePermissions[role]
}

export function getSidebarItemsForPermissions(permissions: string[]): SidebarItem[] {
  const items: SidebarItem[] = [
    { label: 'Dashboard', icon: 'dashboard', to: '/dashboard' },
    { label: 'Maps', icon: 'maps', to: '/maps' },
    { label: 'Hospitals', icon: 'hospitals', to: '/hospitals' },
    { label: 'Insights', icon: 'insights', to: '/insights' },
  ]

  if (permissions.includes('upload:create')) {
    items.push({ label: 'Data Upload', icon: 'upload', to: '/data-upload' })
  } else if (permissions.includes('upload:approve')) {
    items.push({ label: 'Data Approvals', icon: 'upload', to: '/data-upload' })
  }

  items.push({ label: 'Settings', icon: 'settings', to: '/settings' })

  return items
}
