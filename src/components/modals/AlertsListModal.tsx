import React from 'react';
import { X, CloudRain, Clock, Truck, CheckCircle, ShieldAlert, RefreshCw, Wallet } from 'lucide-react';
import { OperationalAlert } from '../../types/travel';

interface AlertsListModalProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: OperationalAlert[];
  onDismissAlert?: (id: string) => void;
  onTriggerAI?: () => void;
  onScanAlerts?: () => Promise<void>;
  isScanningAlerts?: boolean;
}

export const AlertsListModal: React.FC<AlertsListModalProps> = ({
  isOpen,
  onClose,
  alerts,
  onDismissAlert,
  onTriggerAI,
  onScanAlerts,
  isScanningAlerts = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-zinc-900 rounded-2xl max-w-xl w-full border border-zinc-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="px-6 py-4 bg-white border-b border-zinc-200 text-zinc-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-zinc-950">Trung tâm Cảnh báo Vận hành Thời gian thực</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-3.5 max-h-[65vh] overflow-y-auto">
          {alerts.length === 0 ? (
            <div className="text-center py-8 text-zinc-500 text-xs">
              <CheckCircle className="w-8 h-8 text-emerald-700 mx-auto mb-2" />
              Tất cả các tuyến đường, lịch trình và ngân sách đang trong ngưỡng an toàn! Không có cảnh báo mới.
            </div>
          ) : (
            alerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 rounded-2xl border border-zinc-200 bg-zinc-50 hover:bg-white transition flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      alert.category === 'weather'
                        ? 'bg-teal-50 text-teal-700 border-teal-200'
                        : alert.category === 'budget' || alert.category === 'schedule'
                          ? 'bg-rose-50 text-rose-600 border-rose-200'
                          : 'bg-[#142423] text-white border-[#26403E]'
                    }`}
                  >
                    {alert.category === 'weather' ? (
                      <CloudRain className="w-4 h-4" />
                    ) : alert.category === 'budget' ? (
                      <Wallet className="w-4 h-4" />
                    ) : alert.category === 'schedule' ? (
                      <Clock className="w-4 h-4" />
                    ) : (
                      <Truck className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-xs font-bold text-zinc-950">{alert.title}</h4>
                      <span className="text-[10px] text-zinc-400 font-medium">{alert.timeAgo}</span>
                    </div>
                    <p className="text-xs text-zinc-600 mt-1 leading-relaxed">{alert.description}</p>
                  </div>
                </div>

                {onDismissAlert && (
                  <button
                    type="button"
                    onClick={() => onDismissAlert(alert.id)}
                    className="h-8 px-2.5 text-[11px] font-semibold text-zinc-700 hover:text-zinc-950 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-100 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    Đã giải quyết
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="p-4 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            {onScanAlerts && (
              <button
                type="button"
                onClick={onScanAlerts}
                disabled={isScanningAlerts}
                className="h-8 px-3 text-xs font-semibold text-teal-800 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isScanningAlerts ? 'animate-spin' : ''}`} />
                <span>Quét lại cảnh báo</span>
              </button>
            )}
            {onTriggerAI && (
              <button
                type="button"
                onClick={onTriggerAI}
                className="h-8 px-3 text-xs font-semibold text-teal-700 hover:text-teal-800 hover:bg-teal-50 rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Tối ưu lại lịch trình</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-semibold bg-[#142423] text-white rounded-xl hover:bg-[#192B29] transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
