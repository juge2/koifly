import React from 'react';


export default function Arrow3D() {
  return (
    <svg viewBox='0 0 32 32' aria-hidden='true' focusable='false'>
      <defs>
        <linearGradient id='koifly-arrow-3d'
          x1='0'
          y1='0'
          x2='0'
          y2='1'
        >
          <stop offset='0' stopColor='#8fe3ff'/>
          <stop offset='0.55' stopColor='#2f9fd6'/>
          <stop offset='1' stopColor='#0b5f9e'/>
        </linearGradient>
      </defs>
      <path
        d='M16 4 L26 15.5 H20.5 V24 H11.5 V15.5 H6 Z'
        fill='url(#koifly-arrow-3d)'
        stroke='#f5fcff'
        strokeWidth='1.4'
        strokeLinejoin='round'
      />
      <path
        d='M16 4 L26 15.5 H20.5 V17 H11.5 V15.5 H6 Z'
        fill='#bff1ff'
        opacity='0.45'
      />
    </svg>
  );
}
