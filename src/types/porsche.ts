export interface Car {
  id: string;
  name: string;
  tagline: string;
  category: '911' | 'Taycan' | 'Panamera' | 'Cayenne' | 'GT & RS';
  price: number;
  year: number;
  hp: number;
  acceleration: string; // 0-60 mph
  topSpeed: string;
  transmission: string;
  drivetrain: string;
  engine: string;
  image: string;
  gallery: string[];
  colors: { name: string; hex: string; code: string }[];
  wheels: { name: string; price: number; image: string }[];
  interior: { name: string; hex: string; material: string }[];
  featured?: boolean;
  stock: number;
  specs: { [key: string]: string };
}

export interface TestDriveBooking {
  id: string;
  carId: string;
  carName: string;
  fullName: string;
  email: string;
  phone: string;
  date: string;
  time: string;
  location: string;
  status: 'Confirmed' | 'Pending' | 'Completed';
  createdAt: string;
}

export interface CustomBuildState {
  carId: string;
  selectedColor: { name: string; hex: string };
  selectedWheel: { name: string; price: number };
  selectedInterior: { name: string; material: string };
  sportChrono: boolean;
  ceramicBrakes: boolean;
  carbonRoof: boolean;
  burmesterSound: boolean;
}
