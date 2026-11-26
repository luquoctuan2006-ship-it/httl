/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { AlertTriangle, CheckCircle2, Compass, KeyRound } from 'lucide-react';
import { safeJsonResponse } from '../../api';
import { firebaseAuth } from '../../firebase';
import type { GuestTripData } from '../../types/travel';
import { isValidJoinCodeFormat, normalizeJoinCode } from '../../utils/trip/tripJoinHelpers';
import { mapFirebaseAuthError, setPendingRegisteredDisplayName } from '../../utils/trip/tripSyncHelpers';

interface AuthScreenProps {
  initialGuestCode?: string;
  onEnterGuestTrip?: (payload: { joinCode: string; guestName: string; trip: GuestTripData }) => void;
}

export function AuthScreen({ initialGuestCode = '', onEnterGuestTrip }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset' | 'guest'>(
    initialGuestCode ? 'guest' : 'login',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [guestCode, setGuestCode] = useState(initialGuestCode);
  const [guestName, setGuestName] = useState('');
  const [message, setMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialGuestCode) {
      setGuestCode(initialGuestCode);
      setMode('guest');
    }
  }, [initialGuestCode]);

  const handleGuestSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('');
    setSuccessMessage('');

    const cleanCode = normalizeJoinCode(guestCode);
    if (!isValidJoinCodeFormat(cleanCode)) {
      setMessage('Vui lòng nhập mã chuyến đi hợp lệ (5–12 ký tự chữ hoặc số).');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/guest/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          joinCode: cleanCode,
          guestName: guestName.trim() || undefined,
        }),
      });
      const result = await safeJsonResponse<{
        success?: boolean;
        error?: string;
        joinCode?: string;
        guestName?: string;
        trip?: GuestTripData;
      }>(response);

      if (!response.ok || !result?.success || !result.trip) {
        throw new Error(result?.error || 'Không thể vào chuyến đi bằng mã này.');
      }

      onEnterGuestTrip?.({
        joinCode: result.joinCode || cleanCode,
        guestName: result.guestName || guestName.trim() || 'Hành khách',
        trip: result.trip,
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể kết nối máy chủ.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === 'guest') {
      await handleGuestSubmit(event);
      return;
    }

    setIsSubmitting(true);
    setMessage('');
    setSuccessMessage('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setMessage('Vui lòng nhập định dạng email hợp lệ.');
      setIsSubmitting(false);
      return;
    }

    if (mode !== 'reset' && cleanPassword.length < 6) {
      setMessage('Mật khẩu phải có ít nhất 6 ký tự.');
      setIsSubmitting(false);
      return;
    }

    if (mode === 'register' && !name.trim()) {
      setMessage('Vui lòng nhập họ và tên của bạn.');
      setIsSubmitting(false);
      return;
    }

    if (!firebaseAuth) {
      setMessage('Hệ thống chưa cấu hình Firebase Auth nên chưa thể đăng nhập.');
      setIsSubmitting(false);
      return;
    }

    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(firebaseAuth, cleanEmail, cleanPassword);
      } else if (mode === 'register') {
        const cleanName = name.trim();
        const credential = await createUserWithEmailAndPassword(firebaseAuth, cleanEmail, cleanPassword);
        setPendingRegisteredDisplayName(credential.user.uid, cleanName);
        try {
          await updateProfile(credential.user, { displayName: cleanName });
          await credential.user.reload().catch(() => {});
          setPendingRegisteredDisplayName(credential.user.uid, cleanName);
        } catch {}
      } else {
        await sendPasswordResetEmail(firebaseAuth, cleanEmail);
        setSuccessMessage(`Đã gửi liên kết đặt lại mật khẩu tới ${cleanEmail}. Vui lòng kiểm tra hộp thư (kể cả mục Spam).`);
      }
    } catch (error: any) {
      console.warn('Firebase auth failed:', error?.code);
      setMessage(mapFirebaseAuthError(error?.code, mode));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F6F4] text-zinc-900 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-lg overflow-hidden">
        <div className="p-6 sm:p-8">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3.5 flex h-11 w-11 items-center justify-center rounded-xl bg-[#142423] text-teal-300 shadow-xs">
              <Compass className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Voyager</h1>
            <p className="mt-1 text-xs sm:text-sm text-zinc-500">
              {mode === 'login'
                ? 'Đăng nhập để quản lý lịch trình và ngân sách chuyến đi'
                : mode === 'register'
                  ? 'Tạo tài khoản mới cho hành trình của bạn'
                  : mode === 'guest'
                    ? 'Xem lịch trình đoàn dành cho Hành khách'
                    : 'Khôi phục mật khẩu qua email'}
            </p>
          </div>

          <div className="mb-5 grid grid-cols-3 rounded-xl bg-zinc-100 border border-zinc-200 p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setPassword('');
                setMessage('');
                setSuccessMessage('');
              }}
              className={`rounded-lg px-2 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                mode === 'login' || mode === 'reset'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setName('');
                setPassword('');
                setMessage('');
                setSuccessMessage('');
              }}
              className={`rounded-lg px-2 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Đăng ký
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('guest');
                setMessage('');
                setSuccessMessage('');
              }}
              className={`rounded-lg px-2 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                mode === 'guest'
                  ? 'bg-white text-teal-800 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Vào bằng mã
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'guest' ? (
              <>
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-950 flex items-start gap-2.5 leading-relaxed">
                  <KeyRound className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    Nhập <strong>Mã chuyến đi</strong> do trưởng đoàn cung cấp để xem lịch trình, bản đồ và liên hệ đoàn ngay mà không cần tài khoản.
                  </span>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                    Mã tham gia chuyến đi *
                  </label>
                  <input
                    type="text"
                    value={guestCode}
                    onChange={(e) => setGuestCode(e.target.value.toUpperCase())}
                    required
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-mono font-bold tracking-[0.2em] uppercase text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
                    placeholder="V8K4M2"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                    Tên hiển thị của bạn (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
                    placeholder="Ví dụ: Cô Lan (Người thân anh Bình)"
                  />
                </div>
              </>
            ) : (
              <>
                {mode === 'register' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-700">Họ và tên</label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoComplete="name"
                      required
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
                      placeholder="Nguyễn Văn A"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
                    placeholder="email@example.com"
                  />
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="block text-xs font-semibold text-zinc-700">Mật khẩu</label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setPassword('');
                            setMessage('');
                            setSuccessMessage('');
                          }}
                          className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline cursor-pointer"
                        >
                          Quên mật khẩu?
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      minLength={6}
                      required
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
                      placeholder="••••••••"
                    />
                  </div>
                )}
              </>
            )}

            {message && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{message}</span>
              </div>
            )}

            {successMessage && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 rounded-xl px-4 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isSubmitting
                ? 'Đang xử lý...'
                : mode === 'guest'
                  ? 'Vào xem chuyến đi'
                  : mode === 'login'
                    ? 'Đăng nhập'
                    : mode === 'register'
                      ? 'Tạo tài khoản & Đăng nhập'
                      : 'Gửi email đặt lại mật khẩu'}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setMessage('');
                  setSuccessMessage('');
                }}
                className="w-full text-center text-xs font-semibold text-zinc-500 hover:text-zinc-900 pt-1 cursor-pointer"
              >
                ← Quay lại đăng nhập
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
