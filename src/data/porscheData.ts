import { Car } from '../types/porsche';

export const PORSCHE_CARS: Car[] = [
  {
    id: '911-gt3-rs',
    name: '911 GT3 RS',
    tagline: 'Born on the track. Homologated for the road.',
    category: 'GT & RS',
    price: 241300,
    year: 2025,
    hp: 518,
    acceleration: '3.0 sec',
    topSpeed: '184 mph',
    transmission: '7-speed PDK',
    drivetrain: 'Rear-Wheel Drive',
    engine: '4.0-liter naturally aspirated flat-6',
    image: 'https://images.unsplash.com/photo-1614162692292-7ac56d7f7f1e?q=80&w=1600&auto=format&fit=crop',
    gallery: [
      'https://images.unsplash.com/photo-1614162692292-7ac56d7f7f1e?q=80&w=1600&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=1600&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1541348263662-e052662afda3?q=80&w=1600&auto=format&fit=crop'
    ],
    colors: [
      { name: 'Guards Red', hex: '#cc1414', code: 'G1' },
      { name: 'GT Silver Metallic', hex: '#9ca3af', code: 'U2' },
      { name: 'Pythagoras Green', hex: '#166534', code: 'M4' },
      { name: 'Black', hex: '#09090b', code: 'A1' }
    ],
    wheels: [
      { name: '20/21-inch GT3 RS Forged Magnesium', price: 0, image: 'wheel-mag' },
      { name: '20/21-inch GT3 Wheels in Neodyme', price: 6500, image: 'wheel-neo' }
    ],
    interior: [
      { name: 'Race-Tex Interior in Black with Guards Red Stitching', hex: '#18181b', material: 'Alcantara / Carbon' },
      { name: 'Leather Interior in Black / GT Silver', hex: '#27272a', material: 'Nappa Leather' }
    ],
    featured: true,
    stock: 2,
    specs: {
      'Displacement': '3,996 cc',
      'Max Power': '518 hp at 8,500 rpm',
      'Max Torque': '342 lb-ft at 6,300 rpm',
      'Kerb Weight': '1,450 kg',
      'Downforce at Top Speed': '860 kg'
    }
  },
  {
    id: '911-turbo-s',
    name: '911 Turbo S',
    tagline: 'The benchmark of high-performance daily sports cars.',
    category: '911',
    price: 230400,
    year: 2025,
    hp: 640,
    acceleration: '2.6 sec',
    topSpeed: '205 mph',
    transmission: '8-speed Porsche Doppelkupplung (PDK)',
    drivetrain: 'All-Wheel Drive',
    engine: '3.8-liter twin-turbocharged boxer 6',
    image: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?q=80&w=1600&auto=format&fit=crop',
    gallery: [
      'https://images.unsplash.com/photo-1580273916550-e323be2ae537?q=80&w=1600&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1611859244199-9d73d6e50f55?q=80&w=1600&auto=format&fit=crop'
    ],
    colors: [
      { name: 'Gentian Blue Metallic', hex: '#1e40af', code: '1A' },
      { name: 'Jet Black Metallic', hex: '#18181b', code: '2T' },
      { name: 'Carrara White Metallic', hex: '#f4f4f5', code: 'S9' }
    ],
    wheels: [
      { name: '20/21-inch 911 Turbo S Exclusive Design Wheels', price: 0, image: 'turbo-std' },
      { name: 'Center Lock Wheels with Carbon Aeroblades', price: 4200, image: 'turbo-carbon' }
    ],
    interior: [
      { name: 'Club Leather in Truffle Brown', hex: '#78350f', material: 'Full Club Leather' },
      { name: 'Standard Interior in Slate Grey', hex: '#4b5563', material: 'Fine Leather' }
    ],
    featured: true,
    stock: 4,
    specs: {
      'Displacement': '3,745 cc',
      'Max Power': '640 hp at 6,750 rpm',
      'Max Torque': '590 lb-ft at 2,500-4,000 rpm',
      'Kerb Weight': '1,640 kg',
      '0-100 km/h': '2.7 s'
    }
  },
  {
    id: 'taycan-turbo-gt',
    name: 'Taycan Turbo GT',
    tagline: 'Pure electric adrenaline with Weissach package.',
    category: 'Taycan',
    price: 230000,
    year: 2025,
    hp: 1019,
    acceleration: '2.1 sec',
    topSpeed: '190 mph',
    transmission: '2-speed automatic',
    drivetrain: 'Dual Motor All-Wheel Drive',
    engine: 'Permanent Magnet Synchronous Motors',
    image: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=1600&auto=format&fit=crop',
    gallery: [
      'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=1600&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?q=80&w=1600&auto=format&fit=crop'
    ],
    colors: [
      { name: 'Pale Purple Metallic (SkyBlue)', hex: '#3b82f6', code: 'V1' },
      { name: 'Volt Blue Metallic', hex: '#0284c7', code: 'V2' },
      { name: 'Basalt Black', hex: '#0f172a', code: 'V3' }
    ],
    wheels: [
      { name: '21-inch Turbo GT Forged Wheels', price: 0, image: 'taycan-w1' }
    ],
    interior: [
      { name: 'Black Race-Tex with Voltage Blue Accents', hex: '#09090b', material: 'Race-Tex / Carbon' }
    ],
    featured: true,
    stock: 3,
    specs: {
      'Battery Capacity': '105 kWh (Gross)',
      'Max Power with Attack Mode': '1,019 hp',
      'Max Torque': '988 lb-ft',
      'Range (WLTP)': '555 km'
    }
  },
  {
    id: 'panamera-turbo-e-hybrid',
    name: 'Panamera Turbo E-Hybrid',
    tagline: 'Luxury executive saloon meeting track supercar capability.',
    category: 'Panamera',
    price: 191000,
    year: 2025,
    hp: 670,
    acceleration: '3.0 sec',
    topSpeed: '196 mph',
    transmission: '8-speed PDK',
    drivetrain: 'All-Wheel Drive E-Hybrid',
    engine: '4.0L Twin-Turbo V8 + Electric Motor',
    image: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=1600&auto=format&fit=crop',
    gallery: [
      'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=1600&auto=format&fit=crop'
    ],
    colors: [
      { name: 'Montego Blue Metallic', hex: '#0f766e', code: 'P1' },
      { name: 'Dolomite Silver Metallic', hex: '#94a3b8', code: 'P2' }
    ],
    wheels: [
      { name: '21-inch Panamera Turbo Design Wheels', price: 0, image: 'pan-w1' }
    ],
    interior: [
      { name: 'Two-Tone Leather Interior in Black / Bordeaux Red', hex: '#7f1d1d', material: 'Smooth Finish Leather' }
    ],
    featured: false,
    stock: 5,
    specs: {
      'System Power': '670 hp',
      'System Torque': '685 lb-ft',
      'Electric Range': 'approx. 91 km (WLTP)'
    }
  },
  {
    id: 'cayenne-turbo-e-hybrid',
    name: 'Cayenne Turbo E-Hybrid',
    tagline: 'The most powerful Cayenne ever built.',
    category: 'Cayenne',
    price: 196300,
    year: 2025,
    hp: 729,
    acceleration: '3.5 sec',
    topSpeed: '183 mph',
    transmission: '8-speed Tiptronic S',
    drivetrain: 'All-Wheel Drive',
    engine: '4.0L Twin-Turbo V8 + Electric Motor',
    image: 'https://images.unsplash.com/photo-1541348263662-e052662afda3?q=80&w=1600&auto=format&fit=crop',
    gallery: [
      'https://images.unsplash.com/photo-1541348263662-e052662afda3?q=80&w=1600&auto=format&fit=crop'
    ],
    colors: [
      { name: 'Cashmere Beige Metallic', hex: '#d4d4d8', code: 'C1' },
      { name: 'Quartzite Grey Metallic', hex: '#52525b', code: 'C2' }
    ],
    wheels: [
      { name: '22-inch Cayenne Exclusive Design Wheels', price: 2400, image: 'cay-w1' }
    ],
    interior: [
      { name: 'Club Leather in Mojave Beige', hex: '#a8a29e', material: 'Club Leather' }
    ],
    featured: false,
    stock: 4,
    specs: {
      'System Power': '729 hp',
      'System Torque': '700 lb-ft',
      'Towing Capacity': '3,500 kg'
    }
  }
];
