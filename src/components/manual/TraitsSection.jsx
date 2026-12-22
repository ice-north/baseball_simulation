import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の選手特性の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const TraitsSection = () => (
  <div className="space-y-4">
    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1">野手特性</h3>
    <Entry title="俊足（speedster）">
      走力73〜88、盗塁68〜85。足は光るが、ミート・パワーは控えめ。
    </Entry>
    <Entry title="強打（slugger）">
      パワー63〜78。走力・盗塁は低め。典型的なパワーヒッター。
    </Entry>
    <Entry title="守備職人（defender）">
      守備73〜88、肩力67〜83。打撃は弱め。
    </Entry>
    <Entry title="巧打（contactHitter）">
      ミート65〜80、選球眼58〜75。パワーは控えめ。
    </Entry>
    <Entry title="選球眼（eyeMaster）">
      選球眼68〜83。四球を多く選べる。
    </Entry>
    <Entry title="走塁巧者（baserunner）">
      走力68〜83、盗塁71〜86。俊足に加え走塁技術が高い。
    </Entry>
    <Entry title="強肩（armStrong）">
      肩力71〜86、守備47〜65。強肩の外野手・捕手向き。
    </Entry>
    <Entry title="俊足巧打（speedContact）">
      ミート61〜75、走力65〜80、盗塁61〜78。パワーは控えめ。
    </Entry>
    <Entry title="強打強肩（powerArm）">
      パワー58〜73、肩力68〜83。走力・盗塁は低め。
    </Entry>

    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-6">投手特性</h3>
    <Entry title="速球派（fireballer）">
      肩力80〜92で球が速い。制球は28〜45とやや荒い。
    </Entry>
    <Entry title="制球派（controlPitcher）">
      制球58〜73。球速は控えめだがスタミナは77〜108と高め。
    </Entry>
    <Entry title="鉄腕（ironman）">
      スタミナ100〜135。長いイニングを投げ切れる。
    </Entry>
    <Entry title="変化球（breakingBall）">
      球種が2つ多い。制球48〜63、スタミナ75〜103。
    </Entry>
    <Entry title="ゴロ量産（sinkerballer）">
      制球52〜68、スタミナ87〜118。
    </Entry>
    <Entry title="奪三振（strikeoutArtist）">
      肩力75〜88、回転数60〜85。制球は30〜48とやや荒い。
    </Entry>
    <Entry title="特性の付与ルール">
      数字はトライアウトなどに出てくる候補の、入ってくる時点の値。その後の練習と経験で変わる。
      候補の65%に特性が付く（二刀流は付かない）。付くときは1つ75%、2つ20%、3つ4%、4つ1%。
      複数特性が重なった場合は、各能力値のうち高い方が採用される。
    </Entry>
  </div>
);
