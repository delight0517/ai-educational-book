import { FileSyncProvider } from '@/services/sync/file/provider';
import { buildGoogleDriveProvider } from '../gdrive/buildGoogleDriveProvider';

export const buildBlueCloudProvider = async (): Promise<FileSyncProvider | null> => {
  return await buildGoogleDriveProvider();
};