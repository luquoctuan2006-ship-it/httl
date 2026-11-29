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
import coastalRouteImg from '../../assets/images/voyager_coastal_route_1795948113235.jpg';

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
        setSuccessMessage(
          `Đã gửi liên kết đặt lại mật khẩu tới ${cleanEmail}. Vui lòng kiểm tra hộp thư (kể cả mục Spam).`,
        );
      }
    } catch (error: any) {
      console.warn('Firebase auth failed:', error?.code);
      setMessage(mapFirebaseAuthError(error?.code, mode));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white text-zinc-900">
      {/* Left Editorial Photography Column */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 bg-[#142423] overflow-hidden flex-col justify-between p-10 xl:p-14 text-white">
        <img
          src={coastalRouteImg}
          alt="Cung đường biển đèo Hải Vân buổi sớm"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B1716]/90 via-[#0B1716]/30 to-[#0B1716]/45"
        />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-700 flex items-center justify-center text-white">
            <Compass className="w-4 h-4" />
          </div>
          <span className="text-lg font-bold tracking-tight">Voyager</span>
        </div>

        <div className="relative z-10 max-w-xl space-y-3">
          <h2 className="text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-balance">
            Điều phối trọn vẹn từng chặng đường và chi phí chuyến đi.
          </h2>
          <p className="text-sm text-zinc-200/90 leading-relaxed">
            Lịch trình theo khung giờ · Bản đồ tuyến đường thực tế · Theo dõi đoàn và quyết toán ngân sách minh bạch.
          </p>
        </div>
      </div>

      {/* Right Clean Form Column */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 bg-white">
        <div className="w-full max-w-[390px] mx-auto space-y-7">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-8 h-8 rounded-lg bg-[#142423] text-teal-300 flex items-center justify-center">
              <Compass className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-zinc-950">Voyager</span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
              {mode === 'login'
                ? 'Đăng nhập'
                : mode === 'register'
                  ? 'Tạo tài khoản mới'
                  : mode === 'guest'
                    ? 'Xem lịch trình đoàn'
                    : 'Đặt lại mật khẩu'}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500">
              {mode === 'login'
                ? 'Truy cập bảng điều phối lịch trình, tuyến đường và ngân sách của bạn.'
                : mode === 'register'
                  ? 'Bắt đầu tạo và chia sẻ hành trình cùng đoàn.'
                  : mode === 'guest'
                    ? 'Nhập mã do trưởng đoàn cung cấp để theo dõi chuyến đi mà không cần tài khoản.'
                    : 'Nhập email để nhận liên kết khôi phục mật khẩu.'}
            </p>
          </div>

          {/* Clean Underline Mode Tabs */}
          <div className="grid grid-cols-3 border-b border-zinc-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setPassword('');
                setMessage('');
                setSuccessMessage('');
              }}
              className={`pb-2.5 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${
                mode === 'login' || mode === 'reset'
                  ? 'border-teal-700 text-teal-800'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900'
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
              className={`pb-2.5 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${
                mode === 'register'
                  ? 'border-teal-700 text-teal-800'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900'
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
              className={`pb-2.5 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${
                mode === 'guest'
                  ? 'border-teal-700 text-teal-800'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Vào bằng mã
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'guest' ? (
              <>
                <div className="flex items-start gap-2 text-xs text-zinc-600 leading-relaxed pb-1">
                  <KeyRound className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    Dùng mã tham gia 5–12 ký tự để xem lịch trình, điểm dừng trên bản đồ và thông tin liên hệ đoàn.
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
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm font-mono font-bold tracking-[0.2em] uppercase text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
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
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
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
                      className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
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
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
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
                      className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition"
                      placeholder="••••••••"
                    />
                  </div>
                )}
              </>
            )}

            {message && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{message}</span>
              </div>
            )}

            {successMessage && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 rounded-lg px-4 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap"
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
