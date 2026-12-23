/**
 * src/context/BleContext.tsx
 * Scopo: Facade React Context per monitoraggio hardware BLE, streaming telemetrico VBT/Cardio/T7
 *        e re-export integrale di policy, parser GATT e simulatore cinematico.
 * Usato da: src/hooks/useBle.ts, src/App.tsx, feature VBT/Analysis e suite test BLE.
 * Dipende da: src/types, src/services/ble.
 */

import React, { createContext, useContext, useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  BleDeviceInfo, BleConnectionStatus, BleDeviceNative,
  LiveTelemetryState, LinearTransducerRepetition, TierLevel
} from '../types';
import {
  SIMULATOR_INTERVAL_MS, SIMULATED_SCAN_DURATION_MS, SIMULATED_CONNECT_DELAY_MS,
  SIMULATED_DISCONNECT_DELAY_MS, DEFAULT_ALLOWED_TIER,
  MSG_ERR_TIER1_BLE_BLOCKED, MSG_ERR_TIER2_PROPRIETARY_ONLY,
  MSG_ERR_NO_GATT_SERVER, MSG_ERR_GATT_SERVICE_NOT_FOUND,
  MSG_ERR_GATT_CONNECTION_FAILED, MSG_ERR_SCAN_FAILED,
  DEFAULT_SIMULATED_DEVICES,
  checkWebBluetoothSupport, isBleEnabledForTier, isDeviceAllowedForTier,
  isSimulatedDeviceId, isBleSimulatorAllowed,
  resolveInitialSimulatorState, persistBleSimulatorPreference,
  buildNativeBleDeviceInfo, requestNativeBleDevice, validateBleConnectTarget,
  cleanupNativeGattEntry, subscribeNativeGattCharacteristics, disconnectNativeBleDevice,
  buildInitialSimulatedTelemetry, createMockRepetition,
  appendMockRepetitionToTelemetry, buildSimulatorTickTelemetry,
  type NativeSubscriptionEntry
} from '../services/ble';

export {
  SIMULATOR_INTERVAL_MS, SIMULATED_SCAN_DURATION_MS, SIMULATED_CONNECT_DELAY_MS,
  SIMULATED_DISCONNECT_DELAY_MS, STORAGE_KEY_BLE_SIMULATOR, DEFAULT_ALLOWED_TIER,
  T7_VENDOR_ID, SIMULATED_DEVICE_ID_PREFIX, GATT_HEART_RATE_MEASUREMENT_CHAR_UUID,
  GATT_CYCLING_POWER_MEASUREMENT_CHAR_UUID, GATT_FITNESS_MACHINE_CHAR_UUID,
  GATT_T7_VBT_TELEMETRY_CHAR_UUID, GATT_T7_LACTATE_TELEMETRY_CHAR_UUID,
  DEFAULT_SIMULATED_DEVICES, checkWebBluetoothSupport, isBleEnabledForTier,
  isDeviceAllowedForTier, isT7GattServiceUuid, computeSimulatedKinematics,
  parseHeartRateMeasurement, parseVbtTelemetryPacket, parseT7LactatePacket,
  type SimulatedKinematicsSample
} from '../services/ble';

export interface BleContextValue {
  devices: readonly BleDeviceInfo[];
  connectedDevices: BleDeviceInfo[];
  isScanning: boolean;
  isBluetoothSupported: boolean;
  isSimulatorActive: boolean;
  isBleAllowedForTier: boolean;
  allowedTier: TierLevel;
  connectionError: string | null;
  liveTelemetry: LiveTelemetryState | null;
  isAnyConnected: boolean;
  isVbtConnected: boolean;
  isHeartRateConnected: boolean;
  startScan: () => Promise<void>;
  stopScan: () => void;
  connectDevice: (deviceId: string) => Promise<boolean>;
  disconnectDevice: (deviceId: string) => Promise<void>;
  toggleSimulator: (active?: boolean) => void;
  generateMockRepetition: () => LinearTransducerRepetition;
  clearTelemetry: () => void;
}

export interface BleProviderProps {
  children?: React.ReactNode;
  initialDevices?: readonly BleDeviceInfo[];
  autoStartSimulator?: boolean;
  allowedTier?: TierLevel;
}

export const BleContext = createContext<BleContextValue | null>(null);

/**
 * Provider React per la gestione della telemetria hardware, Web Bluetooth API e gating per Tier.
 * @param props Proprieta del provider (figli, dispositivi iniziali, autostart simulatore, Tier abilitato)
 * @returns Elemento React Provider con memoizzazione ottimale
 */
export const BleProvider: React.FC<BleProviderProps> = ({
  children,
  initialDevices,
  autoStartSimulator,
  allowedTier = DEFAULT_ALLOWED_TIER
}) => {
  const isMountedRef = useRef<boolean>(true);
  const simulatorTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeTimeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanWaiterRef = useRef<(() => void) | null>(null);
  const deviceTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const deviceWaitersRef = useRef<Map<string, () => void>>(new Map());
  const pendingStatusRef = useRef<Map<string, BleConnectionStatus>>(new Map());
  const nativeDevicesRef = useRef<Map<string, BleDeviceNative>>(new Map());
  const nativeSubscriptionsRef = useRef<Map<string, NativeSubscriptionEntry>>(new Map());

  const repCounterRef = useRef<number>(0);
  const simTickRef = useRef<number>(0);
  const gattSeqRef = useRef<number>(0);

  const isBluetoothSupported = useMemo<boolean>(() => checkWebBluetoothSupport(), []);
  const isBleAllowedForTier = useMemo<boolean>(() => isBleEnabledForTier(allowedTier), [allowedTier]);
  const isSimulatorAllowed = useMemo<boolean>(() => isBleSimulatorAllowed(autoStartSimulator), [autoStartSimulator]);

  const [devices, setDevices] = useState<readonly BleDeviceInfo[]>(() => initialDevices ?? DEFAULT_SIMULATED_DEVICES);
  const devicesRef = useRef<readonly BleDeviceInfo[]>(devices);
  devicesRef.current = devices;

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [isSimulatorActive, setIsSimulatorActive] = useState<boolean>(() =>
    resolveInitialSimulatorState(allowedTier, autoStartSimulator)
  );
  const isSimulatorActiveRef = useRef<boolean>(isSimulatorActive);
  isSimulatorActiveRef.current = isSimulatorActive;

  const [liveTelemetry, setLiveTelemetry] = useState<LiveTelemetryState | null>(null);

  const connectedDevices = useMemo<BleDeviceInfo[]>(() => devices.filter((d) => d.connectionStatus === 'connected'), [devices]);
  const isAnyConnected = connectedDevices.length > 0;
  const isVbtConnected = connectedDevices.some((d) => d.type === 'vbt_encoder');
  const isHeartRateConnected = connectedDevices.some((d) => d.type === 'heart_rate_strap');

  /** Cancella in sicurezza un singolo timeout registrato rimuovendolo dal set di tracciamento. */
  const clearManagedTimeout = useCallback((handle: ReturnType<typeof setTimeout> | null): void => {
    if (handle === null) return;
    clearTimeout(handle);
    activeTimeoutsRef.current.delete(handle);
  }, []);

  /** Pianifica un timeout registrandolo per la pulizia deterministica su unmount o cancellazione. */
  const scheduleManagedTimeout = useCallback((callback: () => void, delayMs: number): ReturnType<typeof setTimeout> => {
    const handle = setTimeout(() => {
      activeTimeoutsRef.current.delete(handle);
      callback();
    }, delayMs);
    activeTimeoutsRef.current.add(handle);
    return handle;
  }, []);

  /** Annulla eventuali timer e promise pendenti relativi alla transizione di un dispositivo specifico. */
  const cancelDeviceTransition = useCallback((deviceId: string): void => {
    const existingTimer = deviceTimeoutsRef.current.get(deviceId) ?? null;
    if (existingTimer !== null) {
      clearManagedTimeout(existingTimer);
      deviceTimeoutsRef.current.delete(deviceId);
    }
    const pendingWaiter = deviceWaitersRef.current.get(deviceId);
    if (pendingWaiter) {
      deviceWaitersRef.current.delete(deviceId);
      pendingWaiter();
    }
  }, [clearManagedTimeout]);

  /** Pulisce tutti i timer asincroni attivi e risolve eventuali promise di transizione pendenti. */
  const clearAllManagedTimeouts = useCallback((): void => {
    activeTimeoutsRef.current.forEach((handle) => clearTimeout(handle));
    activeTimeoutsRef.current.clear();
    scanTimeoutRef.current = null;
    const resolveScan = scanWaiterRef.current;
    scanWaiterRef.current = null;
    resolveScan?.();
    deviceTimeoutsRef.current.clear();
    deviceWaitersRef.current.forEach((resolveWaiter) => resolveWaiter());
    deviceWaitersRef.current.clear();
  }, []);

  /** Aggiorna lo stato di connessione di un dispositivo tramite aggiornamento funzionale. */
  const updateDeviceStatus = useCallback((deviceId: string, newStatus: BleConnectionStatus): void => {
    setDevices((prev) => prev.map((d) => (d.id === deviceId ? { ...d, connectionStatus: newStatus } : d)));
  }, []);

  /** Rimuove listener GATT nativi e chiude le notifiche Web Bluetooth per un dispositivo specifico. */
  const cleanupNativeSubscription = useCallback((deviceId: string): void => {
    const sub = nativeSubscriptionsRef.current.get(deviceId);
    if (!sub) return;
    nativeSubscriptionsRef.current.delete(deviceId);
    cleanupNativeGattEntry(sub);
  }, []);

  /** Interrompe la scansione BLE attiva cancellando l'eventuale timeout simulato pendente. */
  const stopScan = useCallback((): void => {
    clearManagedTimeout(scanTimeoutRef.current);
    scanTimeoutRef.current = null;
    const resolveScan = scanWaiterRef.current;
    scanWaiterRef.current = null;
    resolveScan?.();
    setIsScanning(false);
  }, [clearManagedTimeout]);

  /** Avvia la scansione dei dispositivi tramite Web Bluetooth API o discovery simulato controllato dal Tier. */
  const startScan = useCallback(async (): Promise<void> => {
    if (!isBleEnabledForTier(allowedTier)) {
      setConnectionError(MSG_ERR_TIER1_BLE_BLOCKED);
      setIsScanning(false);
      return;
    }
    setConnectionError(null);
    stopScan();

    if (!isBluetoothSupported || isSimulatorActiveRef.current) {
      setIsScanning(true);
      await new Promise<void>((resolve) => {
        scanWaiterRef.current = resolve;
        const timerHandle = scheduleManagedTimeout(() => {
          if (scanTimeoutRef.current === timerHandle) scanTimeoutRef.current = null;
          if (scanWaiterRef.current === resolve) scanWaiterRef.current = null;
          if (isMountedRef.current) setIsScanning(false);
          resolve();
        }, SIMULATED_SCAN_DURATION_MS);
        scanTimeoutRef.current = timerHandle;
      });
      return;
    }

    try {
      setIsScanning(true);
      const nativeDevice = await requestNativeBleDevice(allowedTier);
      if (!nativeDevice || !isMountedRef.current) return;

      const candidateInfo = buildNativeBleDeviceInfo(nativeDevice);
      if (!isDeviceAllowedForTier(candidateInfo, allowedTier)) {
        setConnectionError(MSG_ERR_TIER2_PROPRIETARY_ONLY);
        return;
      }

      nativeDevicesRef.current.set(nativeDevice.id, nativeDevice);
      setDevices((prev) =>
        prev.some((d) => d.id === candidateInfo.id)
          ? prev.map((d) => (d.id === candidateInfo.id ? { ...d, ...candidateInfo } : d))
          : [...prev, candidateInfo]
      );
    } catch (err: unknown) {
      if (isMountedRef.current) setConnectionError(err instanceof Error ? err.message : MSG_ERR_SCAN_FAILED);
    } finally {
      if (isMountedRef.current) setIsScanning(false);
    }
  }, [allowedTier, isBluetoothSupported, scheduleManagedTimeout, stopScan]);

  /** Connette un dispositivo BLE nativo tramite GATT oppure attiva la connessione simulata con attesa asincrona. */
  const connectDevice = useCallback(async (deviceId: string): Promise<boolean> => {
    const validation = validateBleConnectTarget(devicesRef.current, deviceId, allowedTier);
    if (!validation.target) {
      setConnectionError(validation.error);
      return false;
    }
    const { target } = validation;

    const effectiveStatus = pendingStatusRef.current.get(deviceId) ?? target.connectionStatus;
    if (effectiveStatus === 'connected') return true;
    if (effectiveStatus === 'connecting') return false;

    setConnectionError(null);
    cancelDeviceTransition(deviceId);

    const nativeDevice = nativeDevicesRef.current.get(deviceId);
    if (nativeDevice && !isSimulatorActiveRef.current) {
      if (!nativeDevice.gatt) {
        setConnectionError(MSG_ERR_NO_GATT_SERVER);
        updateDeviceStatus(deviceId, 'error');
        return false;
      }
      pendingStatusRef.current.set(deviceId, 'connecting');
      updateDeviceStatus(deviceId, 'connecting');

      try {
        cleanupNativeSubscription(deviceId);
        const onDisconnected = (): void => {
          cleanupNativeSubscription(deviceId);
          pendingStatusRef.current.delete(deviceId);
          if (!isMountedRef.current) return;
          updateDeviceStatus(deviceId, 'disconnected');
          if (!devicesRef.current.some((d) => d.id !== deviceId && d.connectionStatus === 'connected')) {
            setLiveTelemetry(null);
          }
        };
        nativeDevice.addEventListener('gattserverdisconnected', onDisconnected);

        const subscribedEntries = await subscribeNativeGattCharacteristics(
          nativeDevice, deviceId, allowedTier, () => isMountedRef.current,
          () => { gattSeqRef.current += 1; return gattSeqRef.current; },
          (updater) => setLiveTelemetry(updater)
        );
        if (subscribedEntries.length === 0) {
          nativeDevice.removeEventListener('gattserverdisconnected', onDisconnected);
          pendingStatusRef.current.delete(deviceId);
          if (isMountedRef.current) {
            updateDeviceStatus(deviceId, 'error');
            setConnectionError(MSG_ERR_GATT_SERVICE_NOT_FOUND);
          }
          return false;
        }

        nativeSubscriptionsRef.current.set(deviceId, { device: nativeDevice, subscriptions: subscribedEntries, onDisconnected });
        pendingStatusRef.current.delete(deviceId);
        if (isMountedRef.current) updateDeviceStatus(deviceId, 'connected');
        return true;
      } catch (err: unknown) {
        cleanupNativeSubscription(deviceId);
        pendingStatusRef.current.delete(deviceId);
        if (isMountedRef.current) {
          updateDeviceStatus(deviceId, 'error');
          setConnectionError(err instanceof Error ? err.message : MSG_ERR_GATT_CONNECTION_FAILED);
        }
        return false;
      }
    }

    pendingStatusRef.current.set(deviceId, 'connecting');
    updateDeviceStatus(deviceId, 'connecting');

    return new Promise<boolean>((resolve) => {
      deviceWaitersRef.current.set(deviceId, () => resolve(false));
      const timerHandle = scheduleManagedTimeout(() => {
        deviceTimeoutsRef.current.delete(deviceId);
        deviceWaitersRef.current.delete(deviceId);
        pendingStatusRef.current.delete(deviceId);
        if (!isMountedRef.current) {
          resolve(false);
          return;
        }
        updateDeviceStatus(deviceId, 'connected');
        setLiveTelemetry((prev) => buildInitialSimulatedTelemetry(prev, target));
        resolve(true);
      }, SIMULATED_CONNECT_DELAY_MS);
      deviceTimeoutsRef.current.set(deviceId, timerHandle);
    });
  }, [allowedTier, cancelDeviceTransition, cleanupNativeSubscription, scheduleManagedTimeout, updateDeviceStatus]);

  /** Disconnette un dispositivo BLE nativo o simulato e pulisce la telemetria residua se nessun sensore resta connesso. */
  const disconnectDevice = useCallback(async (deviceId: string): Promise<void> => {
    const target = devicesRef.current.find((d) => d.id === deviceId);
    if (!target) return;
    const effectiveStatus = pendingStatusRef.current.get(deviceId) ?? target.connectionStatus;
    if (effectiveStatus === 'disconnected' || effectiveStatus === 'disconnecting') return;

    cancelDeviceTransition(deviceId);
    const nativeDevice = nativeDevicesRef.current.get(deviceId);
    if (nativeDevice) {
      cleanupNativeSubscription(deviceId);
      disconnectNativeBleDevice(nativeDevice);
    }

    pendingStatusRef.current.set(deviceId, 'disconnecting');
    updateDeviceStatus(deviceId, 'disconnecting');

    await new Promise<void>((resolve) => {
      deviceWaitersRef.current.set(deviceId, resolve);
      const timerHandle = scheduleManagedTimeout(() => {
        deviceTimeoutsRef.current.delete(deviceId);
        deviceWaitersRef.current.delete(deviceId);
        pendingStatusRef.current.delete(deviceId);
        if (isMountedRef.current) {
          updateDeviceStatus(deviceId, 'disconnected');
          const anyOther = devicesRef.current.some(
            (d) => d.id !== deviceId && (pendingStatusRef.current.get(d.id) ?? d.connectionStatus) === 'connected'
          );
          if (!anyOther) setLiveTelemetry(null);
        }
        resolve();
      }, SIMULATED_DISCONNECT_DELAY_MS);
      deviceTimeoutsRef.current.set(deviceId, timerHandle);
    });
  }, [cancelDeviceTransition, cleanupNativeSubscription, scheduleManagedTimeout, updateDeviceStatus]);

  /** Azzera il buffer della telemetria corrente e resetta i contatori di ripetizioni e tick del simulatore. */
  const clearTelemetry = useCallback((): void => {
    repCounterRef.current = 0;
    simTickRef.current = 0;
    setLiveTelemetry(null);
  }, []);

  /** Genera una ripetizione VBT mock fisicamente coerente con la relazione inversa Forza-Velocita. */
  const generateMockRepetition = useCallback((): LinearTransducerRepetition => {
    repCounterRef.current += 1;
    const completedRep = createMockRepetition(repCounterRef.current);
    setLiveTelemetry((prev) => appendMockRepetitionToTelemetry(prev, completedRep));
    return completedRep;
  }, []);

  /** Attiva o disattiva il simulatore locale a 10 Hz persistendone lo stato in localStorage. */
  const toggleSimulator = useCallback((active?: boolean): void => {
    const nextState = typeof active === 'boolean' ? active : !isSimulatorActiveRef.current;
    if (nextState && !isSimulatorAllowed) return;
    if (nextState && !isBleEnabledForTier(allowedTier)) {
      setConnectionError(MSG_ERR_TIER1_BLE_BLOCKED);
      return;
    }

    setConnectionError(null);
    setIsSimulatorActive(nextState);
    persistBleSimulatorPreference(nextState);

    setDevices((prev) =>
      prev.map((d) => {
        if (!isSimulatedDeviceId(d.id)) return d;
        const shouldConnect = nextState && isDeviceAllowedForTier(d, allowedTier);
        const shouldDisconnect = !nextState && d.connectionStatus !== 'disconnected';
        if (!shouldConnect && !shouldDisconnect) return d;
        cancelDeviceTransition(d.id);
        pendingStatusRef.current.delete(d.id);
        return { ...d, connectionStatus: shouldConnect ? 'connected' : 'disconnected' };
      })
    );
    if (!nextState && !devicesRef.current.some((d) => !isSimulatedDeviceId(d.id) && d.connectionStatus === 'connected')) {
      setLiveTelemetry(null);
    }
  }, [allowedTier, cancelDeviceTransition, isSimulatorAllowed]);

  useEffect(() => {
    setConnectionError(null);
    if (!isBleEnabledForTier(allowedTier) && isSimulatorActiveRef.current) {
      setIsSimulatorActive(false);
      persistBleSimulatorPreference(false);
    }
    setDevices((prev) => {
      let changed = false;
      const next = prev.map((d) => {
        if (d.connectionStatus !== 'disconnected' && !isDeviceAllowedForTier(d, allowedTier)) {
          changed = true;
          cancelDeviceTransition(d.id);
          pendingStatusRef.current.delete(d.id);
          cleanupNativeSubscription(d.id);
          return { ...d, connectionStatus: 'disconnected' as const };
        }
        return d;
      });
      return changed ? next : prev;
    });
  }, [allowedTier, cancelDeviceTransition, cleanupNativeSubscription]);

  useEffect(() => {
    const clearSimTimer = (): void => {
      if (simulatorTimerRef.current) {
        clearInterval(simulatorTimerRef.current);
        simulatorTimerRef.current = null;
      }
    };
    if (!isSimulatorActive || !isBleEnabledForTier(allowedTier)) {
      clearSimTimer();
      return;
    }
    simulatorTimerRef.current = setInterval(() => {
      if (!isMountedRef.current) return;
      simTickRef.current += 1;
      const tick = simTickRef.current;
      setLiveTelemetry((prev) => buildSimulatorTickTelemetry(tick, allowedTier, prev));
    }, SIMULATOR_INTERVAL_MS);
    return clearSimTimer;
  }, [allowedTier, isSimulatorActive]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (simulatorTimerRef.current) clearInterval(simulatorTimerRef.current);
      simulatorTimerRef.current = null;
      clearAllManagedTimeouts();
      for (const id of Array.from(nativeSubscriptionsRef.current.keys())) cleanupNativeSubscription(id);
    };
  }, [cleanupNativeSubscription, clearAllManagedTimeouts]);

  const contextValue: BleContextValue = useMemo(
    () => ({
      devices, connectedDevices, isScanning, isBluetoothSupported, isSimulatorActive,
      isBleAllowedForTier, allowedTier, connectionError, liveTelemetry,
      isAnyConnected, isVbtConnected, isHeartRateConnected,
      startScan, stopScan, connectDevice, disconnectDevice,
      toggleSimulator, generateMockRepetition, clearTelemetry
    }),
    [
      devices, connectedDevices, isScanning, isBluetoothSupported, isSimulatorActive,
      isBleAllowedForTier, allowedTier, connectionError, liveTelemetry,
      isAnyConnected, isVbtConnected, isHeartRateConnected,
      startScan, stopScan, connectDevice, disconnectDevice,
      toggleSimulator, generateMockRepetition, clearTelemetry
    ]
  );

  return <BleContext.Provider value={contextValue}>{children}</BleContext.Provider>;
};

/**
 * Hook interno per accedere al contesto BleContext.
 * Solleva un errore chiaro se invocato fuori da un BleProvider.
 * @returns Valore tipizzato del contesto BLE
 */
export function useBleContext(): BleContextValue {
  const context = useContext(BleContext);
  if (!context) {
    throw new Error('useBleContext must be used within a BleProvider');
  }
  return context;
}
