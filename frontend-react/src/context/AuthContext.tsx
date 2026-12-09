import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  apiRequest,
  SESSION_EXPIRED_EVENT,
  TOKEN_STORAGE_KEY,
} from '../lib/apiClient.ts';
import type { AuthPayload, TenantInfo, UserProfile } from '../types/api.ts';

export interface RegisterTenantParams {
  tenantName: string;
  tenantSlug: string;
  fullName: string;
  email: string;
  password: string;
}

interface AuthContextValue {
  token: string | null;
  user: UserProfile | null;
  tenant: TenantInfo | null;
  isLoading: boolean;
  login: (tenantSlug: string, email: string, password: string) => Promise<void>;
  registerTenant: (params: RegisterTenantParams) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }): ReactNode {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY)
  );
  const [user, setUser] = useState<UserProfile | null>(null);
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(token));

  const logout = useCallback((): void => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setTenant(null);
  }, []);

  useEffect(() => {
    const handleExpired = (): void => {
      logout();
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    };
  }, [logout]);

  useEffect(() => {
    if (!token) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    apiRequest<{ user: UserProfile; tenant: TenantInfo }>('/auth/me')
      .then((data) => {
        if (!cancelled) {
          setUser(data.user);
          setTenant(data.tenant);
        }
      })
      .catch(() => {
        if (!cancelled) {
          logout();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, logout]);

  const login = useCallback(
    async (
      tenantSlug: string,
      email: string,
      password: string
    ): Promise<void> => {
      const data = await apiRequest<AuthPayload>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug, email, password }),
      });
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
      setUser(data.user);
      setTenant(data.tenant);
    },
    []
  );

  const registerTenant = useCallback(
    async (params: RegisterTenantParams): Promise<void> => {
      const data = await apiRequest<AuthPayload>('/auth/register-tenant', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
      setUser(data.user);
      setTenant(data.tenant);
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        tenant,
        isLoading,
        login,
        registerTenant,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
