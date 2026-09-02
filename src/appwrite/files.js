import { BUCKETS } from './ids';
import { getEndpoint, getProjectId } from './client';

export function fileViewUrl(bucketId, fileId) {
  const endpoint = getEndpoint();
  const projectId = getProjectId();
  if (!endpoint || !projectId || !fileId) return '';
  return `${endpoint}/storage/buckets/${bucketId}/files/${fileId}/view?project=${projectId}`;
}

export function fileDownloadUrl(bucketId, fileId) {
  const endpoint = getEndpoint();
  const projectId = getProjectId();
  if (!endpoint || !projectId || !fileId) return '';
  return `${endpoint}/storage/buckets/${bucketId}/files/${fileId}/download?project=${projectId}`;
}

export function avatarUrl(fileId) {
  return fileViewUrl(BUCKETS.avatars, fileId);
}

export function resolveFileUrl(path) {
  if (!path) return undefined;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const base = import.meta.env.VITE_FILE_BASE_URL || '';
  return `${base}${path}`;
}
