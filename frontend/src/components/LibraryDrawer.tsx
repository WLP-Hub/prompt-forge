import React, { useEffect, useState } from 'react';
import { BookMarked, Search, Star, Trash2, X } from 'lucide-react';
import { api } from '../api';
import type { LibraryItem } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  onLoad: (text: string) => void;
}

export default function LibraryDrawer({ open, onClose, onLoad }: Props) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [keyword, setKeyword] = useState('');

  const load = () => api.library(keyword).then(setItems).catch(() => {});

  useEffect(() => {
    if (open) load();
  }, [open, keyword]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={onClose}>
      <div
        className="w-full max-w-md bg-white h-full shadow-xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2 font-medium">
            <BookMarked size={18} className="text-indigo-600" />
            我的提示词库
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>
        <div className="p-4 border-b border-slate-100">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
            <Search size={15} className="text-slate-400" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索标题或提示词内容…"
              className="bg-transparent outline-none text-sm w-full"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {items.length === 0 ? (
            <div className="text-center text-sm text-slate-400 py-12">暂无收藏。优化结果卡片右下角可一键「收藏入库」。</div>
          ) : (
            items.map((it) => (
              <div key={it.id} className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm text-slate-800 truncate">{it.title}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={async () => {
                        await api.favLibrary(it.id);
                        load();
                      }}
                      className={`p-1 rounded hover:bg-slate-100 ${it.favorite ? 'text-amber-500' : 'text-slate-300'}`}
                    >
                      <Star size={15} fill={it.favorite ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteLibrary(it.id);
                        load();
                      }}
                      className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-slate-500 line-clamp-3 prompt-pre bg-slate-50 p-2 rounded-lg">{it.optimized}</div>
                <button
                  onClick={() => {
                    onLoad(it.optimized);
                    onClose();
                  }}
                  className="text-xs text-indigo-600 hover:text-indigo-800"
                >
                  载入到工作台 →
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
