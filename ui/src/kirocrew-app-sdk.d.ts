// Local ambient declarations matching Kiro Crew's vendored SDK host contract
// (`/vendor/kirocrew-app-sdk.d.ts`) so `tsc` runs cleanly offline without
// installing `@kirocrew/app-sdk` (resolved at runtime via host import map).

declare module '@kirocrew/app-sdk' {
  export interface AppApi {
    raw(path: string, init?: RequestInit): Promise<Response>
    request<T = unknown>(path: string, init?: RequestInit): Promise<T>
    get<T = unknown>(path: string, init?: RequestInit): Promise<T>
    post<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
    put<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
    patch<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
    del<T = unknown>(path: string, init?: RequestInit): Promise<T>
  }

  export interface AppApiError extends Error {
    readonly status: number
    readonly body: string
  }

  export interface AppPermissions {
    api: string[]
    events: string[]
    browser?: string[]
  }

  export interface AppUpdate {
    available: boolean
    latestVersion: string
    checkedAt: string | null
  }

  export interface AppSession {
    sessionKey: string
  }

  export interface AppInfo {
    name: string
    version: string
    permissions: AppPermissions
    active?: boolean
    update?: AppUpdate
    session?: AppSession
  }

  export interface AppTheme {
    mode: 'dark' | 'light'
    accent: string
    colorTheme: string
  }

  export type NotifyType = 'info' | 'success' | 'warning' | 'error'

  export const APP_SDK_LEVEL: number
  export function useAppApi(): AppApi
  export function useAppEvents(event: string, callback: (data: unknown) => void): void
  export function useAppInfo(): AppInfo
  export function useTheme(): AppTheme
  export function useNavigate(): (path: string) => void
  export function useNotify(): (message: string, type?: NotifyType) => void
  export function useNavBadge(): (count: number) => void
}

declare module '@kirocrew/app-sdk/ui' {
  import type * as React from 'react'

  export function Card(
    props: Omit<React.ComponentPropsWithoutRef<'div'>, 'dangerouslySetInnerHTML'>,
  ): React.ReactElement

  export function CardTitle(
    props: Omit<React.ComponentPropsWithoutRef<'h3'>, 'dangerouslySetInnerHTML'>,
  ): React.ReactElement

  export const Btn: React.ForwardRefExoticComponent<
    React.ButtonHTMLAttributes<HTMLButtonElement> & {
      danger?: boolean
      primary?: boolean
      busy?: boolean
    } & React.RefAttributes<HTMLButtonElement>
  >

  export function Badge(
    props: {
      variant: 'ok' | 'err' | 'warn' | 'aim' | 'muted'
      children: React.ReactNode
    } & Omit<React.ComponentPropsWithoutRef<'span'>, 'children' | 'dangerouslySetInnerHTML'>,
  ): React.ReactElement

  export function StatCard(
    props: {
      label: string
      value?: string | number | null
      accent?: boolean
      colorClass?: string
      delay?: number
      onClick?: () => void
      active?: boolean
      title?: string
    } & Omit<React.ComponentPropsWithoutRef<'div'>, 'title' | 'onClick' | 'dangerouslySetInnerHTML'>,
  ): React.ReactElement

  export function EmptyState(props: {
    icon: React.ReactNode
    title: string
    subtitle?: string
    action?: React.ReactNode
    testId?: string
  }): React.ReactElement

  export function PageHeader(props: {
    title: React.ReactNode
    subtitle?: string
    actions?: React.ReactNode
  }): React.ReactElement

  export const Toggle: React.ForwardRefExoticComponent<
    {
      checked: boolean
      onChange: (v: boolean) => void
      disabled?: boolean
      busy?: boolean
      label?: string
      describedBy?: string
      id?: string
      tone?: 'accent' | 'muted'
    } & React.RefAttributes<HTMLButtonElement>
  >
}
