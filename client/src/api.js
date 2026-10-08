import axios from 'axios';

const DEV_API_URL = 'http://localhost:5001/api';
const API_URL = 'http://localhost:5000/api';

export function getApiUrl() {
  return window.location.hostname === 'localhost' ? DEV_API_URL : API_URL;
}

export function getAuthHeaders(userId, role) {
  return {
    'Content-Type': 'application/json',
    'x-dev-user-id': userId,
    'x-dev-user-role': role
  };
}

export async function apiRequest(path, options = {}, userId, role) {
  const axiosInstance = axios.create({
    baseURL: getApiUrl(),
    headers: getAuthHeaders(userId, role)
  });

  try {
    const response = await axiosInstance.request({
      url: path,
      ...options
    });
    return response.data;
  } catch (error) {
    const message = error.response?.data?.message || error.message;
    throw new Error(message);
  }
}
