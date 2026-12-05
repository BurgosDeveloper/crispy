import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { DualPrintersConfig } from '../data/mockData';
import {
  IoCheckmarkCircle,
  IoPrintOutline,
  IoRestaurantOutline,
  IoCardOutline,
  IoLayersOutline,
} from 'react-icons/io5';

export const PrinterSettingsPanel: React.FC = () => {
  const { getPrintersConfig, updatePrintersConfig, testPrinter } = useApp();

  const [printersConfig, setPrintersConfig] = useState<DualPrintersConfig>({
    cocina: {
      name: 'Impresora Cocina / KDS',
      enabled: true,
      host: '192.168.1.200',
      port: 9100,
      timeoutMs: 5000,
      copies: 1,
      connectionType: 'lan',
      paperWidth: '80mm',
      usbDeviceName: '',
    },
    caja: {
      name: 'Impresora Caja / Mostrador',
      enabled: true,
      host: '192.168.1.201',
      port: 9100,
      timeoutMs: 5000,
      copies: 1,
      connectionType: 'usb',
      paperWidth: '58mm',
      usbDeviceName: 'POS-58',
    },
  });
  const [isSavingPrinters, setIsSavingPrinters] = useState(false);
  const [printersFeedback, setPrintersFeedback] = useState('');
  const [printersError, setPrintersError] = useState('');
  const [testingPrinterKey, setTestingPrinterKey] = useState<string | null>(null);

  useEffect(() => {
    void getPrintersConfig()
      .then((cfg) => {
        if (cfg) setPrintersConfig(cfg);
      })
      .catch((err: any) => {
        setPrintersError(err?.message || 'No se pudo cargar la configuración de impresoras.');
      });
  }, [getPrintersConfig]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header Info */}
      <div className="p-6 rounded-3xl bg-white border border-yellow-400/40 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-yellow-400/30 border border-yellow-500/40 flex items-center justify-center text-yellow-800 text-2xl">
            <IoPrintOutline />
          </div>
          <div>
            <h2 className="text-lg font-black text-black uppercase">Sistema de Impresoras Térmicas Duales</h2>
            <p className="text-xs text-gray-500 font-medium">
              Soporta <strong>Cocina (80mm LAN/Red)</strong> y <strong>Caja (58mm/80mm USB o LAN)</strong>.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={testingPrinterKey !== null}
          onClick={async () => {
            setTestingPrinterKey('ambas');
            setPrintersFeedback('');
            setPrintersError('');
            try {
              await testPrinter('ambas');
              setPrintersFeedback('✅ ¡Impresión de prueba enviada exitosamente a AMBAS impresoras!');
            } catch (err: any) {
              setPrintersError(err.message || 'Error en test de impresoras.');
            } finally {
              setTestingPrinterKey(null);
            }
          }}
          className="px-4 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-500 text-black border border-yellow-500 font-black text-xs flex items-center gap-2 shadow-xs transition-all whitespace-nowrap cursor-pointer"
        >
          <IoLayersOutline className="text-base" />
          <span>{testingPrinterKey === 'ambas' ? 'PROBANDO...' : 'PROBAR AMBAS'}</span>
        </button>
      </div>

      {printersFeedback && (
        <div className="p-3.5 rounded-2xl bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-black text-center flex items-center justify-center gap-2 shadow-xs">
          <IoCheckmarkCircle className="text-lg" />
          <span>{printersFeedback}</span>
        </div>
      )}

      {printersError && (
        <div className="p-3.5 rounded-2xl bg-red-100 border border-red-300 text-red-800 text-xs font-black text-center shadow-xs">
          ⚠️ {printersError}
        </div>
      )}

      {/* Formulario 2 Columnas para Cocina y Caja */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* PANEL 1: IMPRESORA DE COCINA */}
        <div
          className={`p-6 rounded-3xl border shadow-xs space-y-4 transition-all ${
            printersConfig.cocina.enabled
              ? 'bg-white border-yellow-400/50'
              : 'bg-stone-50 border-gray-200 opacity-80'
          }`}
        >
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-yellow-400/30 text-yellow-800 flex items-center justify-center text-xl">
                <IoRestaurantOutline />
              </div>
              <div>
                <h3 className="font-black text-base text-black">🍳 Impresora de Cocina</h3>
                <span className="text-[10px] text-gray-500 font-bold block">Comandas y Adiciones de Cocina</span>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={printersConfig.cocina.enabled}
                onChange={(e) =>
                  setPrintersConfig((prev) => ({
                    ...prev,
                    cocina: { ...prev.cocina, enabled: e.target.checked },
                  }))
                }
                className="w-5 h-5 rounded accent-yellow-500 cursor-pointer"
              />
              <span className={`text-xs font-black ${printersConfig.cocina.enabled ? 'text-emerald-700' : 'text-gray-400'}`}>
                {printersConfig.cocina.enabled ? '🟢 ACTIVA' : '🔴 INACTIVA'}
              </span>
            </label>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Nombre / Identificador:</label>
              <input
                type="text"
                value={printersConfig.cocina.name}
                onChange={(e) =>
                  setPrintersConfig((prev) => ({
                    ...prev,
                    cocina: { ...prev.cocina, name: e.target.value },
                  }))
                }
                placeholder="Impresora Cocina"
                className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
              />
            </div>

            {/* Tipo de Conexión */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Tipo de Conexión:</label>
                <select
                  value={printersConfig.cocina.connectionType || 'lan'}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      cocina: { ...prev.cocina, connectionType: e.target.value as 'lan' | 'usb' },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                >
                  <option value="lan">🌐 Red / LAN (Ethernet)</option>
                  <option value="usb">🔌 USB Directo (Windows)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Ancho de Papel:</label>
                <select
                  value={printersConfig.cocina.paperWidth || '80mm'}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      cocina: { ...prev.cocina, paperWidth: e.target.value as '80mm' | '58mm' },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                >
                  <option value="80mm">📄 80 mm (Cocina Estándar)</option>
                  <option value="58mm">🧾 58 mm (Compacto)</option>
                </select>
              </div>
            </div>

            {/* Campos LAN vs USB */}
            {printersConfig.cocina.connectionType !== 'usb' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Dirección IP (Host):</label>
                  <input
                    type="text"
                    value={printersConfig.cocina.host}
                    onChange={(e) =>
                      setPrintersConfig((prev) => ({
                        ...prev,
                        cocina: { ...prev.cocina, host: e.target.value },
                      }))
                    }
                    placeholder="192.168.1.200"
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-mono font-bold text-black outline-none focus:border-yellow-400"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-700 block mb-1">Puerto (Port):</label>
                  <input
                    type="number"
                    value={printersConfig.cocina.port}
                    onChange={(e) =>
                      setPrintersConfig((prev) => ({
                        ...prev,
                        cocina: { ...prev.cocina, port: parseInt(e.target.value, 10) || 9100 },
                      }))
                    }
                    placeholder="9100"
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-mono font-bold text-black outline-none focus:border-yellow-400"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="font-bold text-gray-700 block mb-1">Nombre Impresora USB en Windows:</label>
                <input
                  type="text"
                  value={printersConfig.cocina.usbDeviceName || ''}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      cocina: { ...prev.cocina, usbDeviceName: e.target.value },
                    }))
                  }
                  placeholder="Ej: POS-80, Thermal Printer"
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Copias por Ticket:</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={printersConfig.cocina.copies}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      cocina: { ...prev.cocina, copies: parseInt(e.target.value, 10) || 1 },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Timeout (ms):</label>
                <input
                  type="number"
                  step={500}
                  value={printersConfig.cocina.timeoutMs}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      cocina: { ...prev.cocina, timeoutMs: parseInt(e.target.value, 10) || 5000 },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-mono text-black outline-none focus:border-yellow-400"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                disabled={testingPrinterKey !== null || !printersConfig.cocina.enabled}
                onClick={async () => {
                  setTestingPrinterKey('cocina');
                  setPrintersFeedback('');
                  setPrintersError('');
                  try {
                    await testPrinter('cocina');
                    setPrintersFeedback('✅ ¡Impresión de prueba enviada exitosamente a Cocina!');
                  } catch (err: any) {
                    setPrintersError(err.message || 'Error al conectar con la impresora de cocina.');
                  } finally {
                    setTestingPrinterKey(null);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-500 disabled:opacity-50 text-black font-black text-xs border border-yellow-500 shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <IoPrintOutline />
                <span>{testingPrinterKey === 'cocina' ? 'PROBANDO...' : '🧪 IMPRESIÓN DE PRUEBA COCINA'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* PANEL 2: IMPRESORA DE CAJA */}
        <div
          className={`p-6 rounded-3xl border shadow-xs space-y-4 transition-all ${
            printersConfig.caja.enabled
              ? 'bg-white border-yellow-400/50'
              : 'bg-stone-50 border-gray-200 opacity-80'
          }`}
        >
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-yellow-400/30 text-yellow-800 flex items-center justify-center text-xl">
                <IoCardOutline />
              </div>
              <div>
                <h3 className="font-black text-base text-black">💳 Impresora de Caja</h3>
                <span className="text-[10px] text-gray-500 font-bold block">Pre-Cuentas, Reportes y Cierres</span>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={printersConfig.caja.enabled}
                onChange={(e) =>
                  setPrintersConfig((prev) => ({
                    ...prev,
                    caja: { ...prev.caja, enabled: e.target.checked },
                  }))
                }
                className="w-5 h-5 rounded accent-yellow-500 cursor-pointer"
              />
              <span className={`text-xs font-black ${printersConfig.caja.enabled ? 'text-emerald-700' : 'text-gray-400'}`}>
                {printersConfig.caja.enabled ? '🟢 ACTIVA' : '🔴 INACTIVA'}
              </span>
            </label>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Nombre / Identificador:</label>
              <input
                type="text"
                value={printersConfig.caja.name}
                onChange={(e) =>
                  setPrintersConfig((prev) => ({
                    ...prev,
                    caja: { ...prev.caja, name: e.target.value },
                  }))
                }
                placeholder="Impresora Caja"
                className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
              />
            </div>

            {/* Tipo de Conexión y Ancho */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Tipo de Conexión:</label>
                <select
                  value={printersConfig.caja.connectionType || 'usb'}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      caja: { ...prev.caja, connectionType: e.target.value as 'lan' | 'usb' },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                >
                  <option value="usb">🔌 USB Directo (Windows)</option>
                  <option value="lan">🌐 Red / LAN (Ethernet)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Ancho de Papel:</label>
                <select
                  value={printersConfig.caja.paperWidth || '58mm'}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      caja: { ...prev.caja, paperWidth: e.target.value as '80mm' | '58mm' },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                >
                  <option value="58mm">🧾 58 mm (Caja Estándar USB)</option>
                  <option value="80mm">📄 80 mm (Estándar)</option>
                </select>
              </div>
            </div>

            {/* Campos LAN vs USB */}
            {printersConfig.caja.connectionType === 'lan' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Dirección IP (Host):</label>
                  <input
                    type="text"
                    value={printersConfig.caja.host}
                    onChange={(e) =>
                      setPrintersConfig((prev) => ({
                        ...prev,
                        caja: { ...prev.caja, host: e.target.value },
                      }))
                    }
                    placeholder="192.168.1.201"
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-mono font-bold text-black outline-none focus:border-yellow-400"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-700 block mb-1">Puerto (Port):</label>
                  <input
                    type="number"
                    value={printersConfig.caja.port}
                    onChange={(e) =>
                      setPrintersConfig((prev) => ({
                        ...prev,
                        caja: { ...prev.caja, port: parseInt(e.target.value, 10) || 9100 },
                      }))
                    }
                    placeholder="9100"
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-mono font-bold text-black outline-none focus:border-yellow-400"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="font-bold text-gray-700 block mb-1">Nombre Impresora USB en Windows:</label>
                <input
                  type="text"
                  value={printersConfig.caja.usbDeviceName || 'POS-58'}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      caja: { ...prev.caja, usbDeviceName: e.target.value },
                    }))
                  }
                  placeholder="Ej: POS-58, Generic / Text Only"
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Copias por Ticket:</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={printersConfig.caja.copies}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      caja: { ...prev.caja, copies: parseInt(e.target.value, 10) || 1 },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-bold text-black outline-none focus:border-yellow-400"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Timeout (ms):</label>
                <input
                  type="number"
                  step={500}
                  value={printersConfig.caja.timeoutMs}
                  onChange={(e) =>
                    setPrintersConfig((prev) => ({
                      ...prev,
                      caja: { ...prev.caja, timeoutMs: parseInt(e.target.value, 10) || 5000 },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-gray-300 font-mono text-black outline-none focus:border-yellow-400"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                disabled={testingPrinterKey !== null || !printersConfig.caja.enabled}
                onClick={async () => {
                  setTestingPrinterKey('caja');
                  setPrintersFeedback('');
                  setPrintersError('');
                  try {
                    await testPrinter('caja');
                    setPrintersFeedback('✅ ¡Impresión de prueba enviada exitosamente a Caja!');
                  } catch (err: any) {
                    setPrintersError(err.message || 'Error al conectar con la impresora de caja.');
                  } finally {
                    setTestingPrinterKey(null);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-500 disabled:opacity-50 text-black font-black text-xs border border-yellow-500 shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <IoPrintOutline />
                <span>{testingPrinterKey === 'caja' ? 'PROBANDO...' : '🧪 IMPRESIÓN DE PRUEBA CAJA'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Botón Guardar Cambios */}
      <div className="pt-4">
        <button
          type="button"
          disabled={isSavingPrinters}
          onClick={async () => {
            setIsSavingPrinters(true);
            setPrintersFeedback('');
            setPrintersError('');
            try {
              const updated = await updatePrintersConfig(printersConfig);
              setPrintersConfig(updated);
              setPrintersFeedback('✅ ¡Configuración de impresoras guardada exitosamente!');
            } catch (err: any) {
              setPrintersError(err.message || 'Error al guardar la configuración de impresoras.');
            } finally {
              setIsSavingPrinters(false);
            }
          }}
          className="w-full py-3.5 rounded-2xl bg-yellow-400 hover:bg-yellow-500 disabled:opacity-50 text-black font-black text-xs border border-yellow-500 shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <IoPrintOutline className="text-base" />
          <span>{isSavingPrinters ? 'GUARDANDO CONFIGURACIÓN...' : '💾 GUARDAR CONFIGURACIÓN DE IMPRESORAS'}</span>
        </button>
      </div>
    </div>
  );
};
