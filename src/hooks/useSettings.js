import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { initDB, getDB } from '@/lib/db';
import { useBusiness } from '@/contexts/BusinessContext';

const getDefaultSettings = (businessType = 'general') => {
  const businessDefaults = {
    general: {
      shopName: 'My Offline Shop',
      currency: 'Rs',
      address: '',
      phone: '',
    },
    jaggery: {
      shopName: 'Jaggery Shop',
      currency: 'PKR',
      address: '',
      phone: '',
    },
    cosmetics: {
      shopName: 'Cosmetics Shop',
      currency: 'PKR',
      address: '',
      phone: '',
    },
  };
  return businessDefaults[businessType] || businessDefaults.general;
};

const mapSettings = (rows, businessType = 'general') => {
  const map = {};
  rows.forEach((row) => {
    map[row.key] = row.value;
  });

  const defaults = getDefaultSettings(businessType);
  return {
    shopName: map['shopName'] ?? defaults.shopName,
    currency: map['currency'] ?? defaults.currency,
    address: map['address'] ?? defaults.address,
    phone: map['phone'] ?? defaults.phone,
  };
};

export const useSettings = () => {
  const { activeBusiness } = useBusiness();
  const defaultSettings = getDefaultSettings(activeBusiness);
  const [settings, setSettings] = useState(defaultSettings);

  useEffect(() => {
    let subscription = null;
    let mounted = true;

    const loadSettings = async () => {
      await initDB(activeBusiness);
      const currentDB = getDB(activeBusiness);
      
      subscription = liveQuery(() => currentDB.settings.toArray()).subscribe({
        next: (rows) => {
          if (mounted) {
            setSettings(mapSettings(rows, activeBusiness));
          }
        },
      });
    };

    loadSettings();

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [activeBusiness]);

  return settings;
};