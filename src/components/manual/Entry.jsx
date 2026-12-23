import React from 'react';

// マニュアルの1項目（見出し・範囲・本文）。各項目のファイルから使う
export const Entry = ({ title, range, children }) => (
  <div className="manual-entry">
    <div>
      <h4>{title}</h4>
      {range && <span>{range}</span>}
    </div>
    <div>{children}</div>
  </div>
);
