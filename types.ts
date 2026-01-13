
export interface ManagementTool {
  id: string;
  name: string;
  url: string;
  icon: string;
  image?: string; // Base64 string for uploaded images
  color: string;
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
}
