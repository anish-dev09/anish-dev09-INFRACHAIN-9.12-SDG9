import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import web3Service from '../services/web3Service';
import apiService from '../services/apiService';
import { toast } from 'react-hot-toast';

interface User {
  id: string;
  walletAddress: string;
  email: string;
  name: string;
  role: 'investor' | 'project_manager' | 'admin';
  kycStatus: 'pending' | 'verified' | 'rejected';
  totalInvested: number;
  totalTokens: number;
  isActive: boolean;
  createdAt: string;
}

interface AuthState {
  // State
  user: User | null;
  walletAddress: string | null;
  chainId: number | null;
  isConnecting: boolean;
  isAuthenticated: boolean;

  // Actions
  connectWallet: () => Promise<void>;
  disconnectWallet: () => void;
  login: (email?: string, name?: string) => Promise<void>;
  logout: () => void;
  updateProfile: (data: { name?: string; email?: string }) => Promise<void>;
  refreshUser: () => Promise<void>;
  setWalletAddress: (address: string | null) => void;
  setChainId: (chainId: number | null) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      // Initial state
      user: null,
      walletAddress: null,
      chainId: null,
      isConnecting: false,
      isAuthenticated: false,

      // Connect wallet action
      connectWallet: async () => {
        set({ isConnecting: true });

        try {
          const { address, chainId } = await web3Service.connectWallet();
          set({
            walletAddress: address,
            chainId,
            isConnecting: false,
          });

          // Setup listeners for account and chain changes
          web3Service.onAccountsChanged((accounts) => {
            if (accounts.length === 0) {
              get().disconnectWallet();
            } else {
              set({ walletAddress: accounts[0] });
              toast('Account changed', { icon: 'ℹ️' });
            }
          });

          web3Service.onChainChanged((chainIdHex) => {
            const newChainId = parseInt(chainIdHex, 16);
            set({ chainId: newChainId });
            toast('Network changed', { icon: 'ℹ️' });
            // Reload page on network change
            window.location.reload();
          });

          return;
        } catch (error) {
          console.error('Wallet connection error:', error);
          set({ isConnecting: false });
          throw error;
        }
      },

      // Disconnect wallet action
      disconnectWallet: () => {
        web3Service.disconnectWallet();
        apiService.clearToken();
        set({
          user: null,
          walletAddress: null,
          chainId: null,
          isAuthenticated: false,
        });
        toast.success('Wallet disconnected');
      },

      // Login action (authenticate with backend)
      login: async (email?: string, name?: string) => {
        const { walletAddress } = get();

        if (!walletAddress) {
          throw new Error('Please connect your wallet first');
        }

        try {
          // 1. Request unique, time-limited, single-use challenge from backend
          const challengeResponse = await apiService.getNonce(walletAddress);
          const message = challengeResponse.message;

          // 2. Sign the server-generated challenge with MetaMask
          const signature = await web3Service.signMessage(message);

          // 3. Authenticate with backend using cryptographic signature
          try {
            const loginResponse = await apiService.login(walletAddress, signature, message);

            apiService.setToken(loginResponse.token);
            set({
              user: loginResponse.user,
              isAuthenticated: true,
            });

            toast.success(`Welcome back, ${loginResponse.user.name || 'Investor'}!`);
          } catch (loginError: any) {
            // If user does not exist (404), request a fresh challenge and register
            if (loginError.response?.status === 404) {
              if (!email || !name) {
                throw new Error('Email and name required for new users');
              }

              const regChallenge = await apiService.getNonce(walletAddress);
              const regSignature = await web3Service.signMessage(regChallenge.message);

              const registerResponse = await apiService.register({
                walletAddress,
                email,
                name,
                signature: regSignature,
                message: regChallenge.message,
              });

              apiService.setToken(registerResponse.token);
              set({
                user: registerResponse.user,
                isAuthenticated: true,
              });

              toast.success(`Welcome to INFRACHAIN, ${name}!`);
            } else {
              throw loginError;
            }
          }
        } catch (error: any) {
          console.error('Login error:', error);
          throw error;
        }
      },

      // Logout action
      logout: () => {
        get().disconnectWallet();
        toast.success('Logged out successfully');
      },

      // Update user profile
      updateProfile: async (data) => {
        try {
          const updatedUser = await apiService.updateProfile(data);
          set({ user: updatedUser });
          toast.success('Profile updated successfully');
        } catch (error) {
          console.error('Profile update error:', error);
          throw error;
        }
      },

      // Refresh user data from backend
      refreshUser: async () => {
        try {
          const user = await apiService.getProfile();
          set({ user });
        } catch (error) {
          console.error('Refresh user error:', error);
          // If refresh fails, user might not be authenticated
          set({ user: null, isAuthenticated: false });
        }
      },

      // Set wallet address (for external updates)
      setWalletAddress: (address) => {
        set({ walletAddress: address });
      },

      // Set chain ID (for external updates)
      setChainId: (chainId) => {
        set({ chainId });
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        // Only persist these fields
        user: state.user,
        walletAddress: state.walletAddress,
        chainId: state.chainId,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
