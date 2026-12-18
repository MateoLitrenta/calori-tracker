// Drawn in a shared 420 × 350 coordinate system, independent of profile data.
// Only one registration screen is present. Decorative art never receives focus.
const orange = 'url(#ob-citrus)';
const porcelain = 'url(#ob-porcelain)';
const graphite = 'url(#ob-graphite)';
const lime = 'url(#ob-leaf)';
const spark = 'M0 -22 Q3 -3 22 0 Q3 3 0 22 Q-3 3 -22 0 Q-3 -3 0 -22';

function Scene({ scene }: { scene: string }) {
  switch (scene) {
    case 'goal':
      return <g transform="rotate(-13 200 183)">
        <circle cx="190" cy="184" r="121" fill="#c94716"/>
        <circle cx="202" cy="182" r="121" fill={orange}/>
        <circle cx="202" cy="182" r="96" fill={porcelain}/>
        <circle cx="202" cy="182" r="74" fill={orange}/>
        <circle cx="202" cy="182" r="50" fill={porcelain}/>
        <circle cx="202" cy="182" r="28" fill={orange}/>
        <path d="M202 182L321 110" stroke="#9f371f" opacity=".22" strokeWidth="13" strokeLinecap="round"/>
        <path d="M202 181L338 91" stroke="#202837" strokeWidth="11" strokeLinecap="round"/>
        <path d="M286 119L293 75L349 40L343 83Z" fill={graphite}/>
        <path d="M293 130L335 139L393 99L348 92Z" fill={graphite}/>
      </g>;
    case 'person':
      return <g transform="rotate(-11 207 175)">
        <rect x="90" y="67" width="244" height="230" rx="58" fill="#df6332"/>
        <rect x="90" y="59" width="244" height="230" rx="58" fill={orange}/>
        <circle cx="211" cy="138" r="44" fill={porcelain}/>
        <path d="M137 241C137 173 283 173 283 241Q283 255 261 255H159Q137 255 137 241" fill={porcelain}/>
        <Badge/>
      </g>;
    case 'calendar':
      return <g transform="rotate(-10 210 180)">
        <rect x="84" y="68" width="253" height="227" rx="38" fill="#d8bda0"/>
        <rect x="84" y="60" width="253" height="227" rx="38" fill={porcelain}/>
        <path d="M84 124V98Q84 60 122 60H299Q337 60 337 98V124Z" fill={orange}/>
        {[142,279].map(x=><rect key={x} x={x} y="38" width="18" height="54" rx="9" fill={graphite}/>)}
        {Array.from({length:12},(_,i)=><rect key={i} x={118+i%4*55} y={148+Math.floor(i/4)*41} width="23" height="20" rx="6" fill={i===5?orange:'#cec4b9'}/>)}
        <Badge/>
      </g>;
    case 'ruler':
      return <g transform="rotate(32 214 180)">
        <rect x="153" y="26" width="109" height="307" rx="25" fill="#cb491b"/>
        <rect x="161" y="20" width="109" height="307" rx="25" fill={orange}/>
        <path d="M244 32V315" stroke="#ffcd7c" strokeWidth="3" strokeLinecap="round"/>
        {Array.from({length:21},(_,i)=><path key={i} d={'M163 '+(47+i*12)+'h'+(i%5===0?48:21)} stroke="#792b0c" strokeWidth={i%5?3:5} strokeLinecap="round"/>)}
        <path d="M120 170h40l19 15-19 16h-40Z" fill={graphite}/>
        <circle cx="221" cy="54" r="10" fill={porcelain}/>
      </g>;
    case 'scale':
      return <g transform="rotate(-10 210 180)">
        <rect x="84" y="67" width="252" height="236" rx="52" fill="#bab0a3"/>
        <rect x="84" y="57" width="252" height="236" rx="52" fill={porcelain}/>
        <path d="M122 129Q210 57 298 129L259 177Q210 142 161 177Z" fill={graphite}/>
        {Array.from({length:11},(_,i)=><path key={i} d={'M210 105v'+(i%5?9:18)} transform={'rotate('+(i-5)*7+' 210 221)'} stroke="white" strokeWidth="3" strokeLinecap="round"/>)}
        <path d="M200 165L242 108L220 165Z" fill={orange}/>
        {[125,243].map(x=><rect key={x} x={x} y="201" width="52" height="60" rx="22" fill="#dad6d0"/>)}
        <circle cx="210" cy="237" r="9" fill={orange}/>
      </g>;
    case 'shoe':
      return <g transform="rotate(16 206 200)" strokeLinejoin="round">
        <path d="M73 159Q53 178 58 240Q63 268 111 268H305Q368 268 375 230Q380 207 343 198L300 188Z" fill={graphite}/>
        <path d="M65 185Q44 218 61 244Q79 261 138 254L188 251Q281 265 345 239Q380 226 371 207L249 170Z" fill={porcelain}/>
        <path d="M65 197L81 109Q91 83 112 113Q155 157 183 113L188 88Q193 67 211 84L261 141Q287 178 353 185Q374 188 374 210Q298 248 160 222Z" fill={orange}/>
        <path d="M70 173Q118 173 151 221L65 201Z" fill="#cf4512"/>
        <path d="M116 154L168 187L190 179L208 217" fill="none" stroke="#ffcf92" strokeWidth="12" strokeLinecap="round"/>
        {[0,1,2,3].map(i=><path key={i} d={'M'+(194+i*18)+' '+(127+i*19)+'l28 -19'} stroke="#fff6ea" strokeWidth="10" strokeLinecap="round"/>)}
        <path d="M284 181L302 200L347 207" fill="none" stroke="#c54113" strokeWidth="6" strokeLinecap="round"/>
      </g>;
    case 'strength':
      return <g transform="rotate(-29 210 180)">
        <rect x="32" y="158" width="356" height="44" rx="13" fill={graphite}/>
        {Array.from({length:10},(_,i)=><path key={i} d={'M'+(171+i*9)+' 162v36'} stroke="#83878c" strokeWidth="3"/>)}
        {[0,1].map(i=><g key={i} transform={i?'translate(420 0) scale(-1 1)':undefined}>
          <rect x="102" y="76" width="55" height="210" rx="24" fill="#bd451b"/>
          <rect x="94" y="70" width="51" height="210" rx="24" fill={orange}/>
          <rect x="60" y="102" width="45" height="156" rx="19" fill="#d74f1a"/>
          <rect x="53" y="96" width="45" height="156" rx="19" fill={orange}/>
          <path d="M109 108v34M66 130v31" stroke="#ffd19c" strokeWidth="7" strokeLinecap="round"/>
        </g>)}
      </g>;
    case 'food':
      return <g>
        <path d="M248 105Q212 19 145 43Q166 117 248 105" fill={lime}/>
        <path d="M249 121Q243 73 280 49" stroke="#4a6235" strokeWidth="9" fill="none" strokeLinecap="round"/>
        <circle cx="251" cy="180" r="105" fill={orange}/>
        <path d="M174 159Q189 121 217 118" stroke="#ffdf86" strokeWidth="10" fill="none" strokeLinecap="round"/>
        <g transform="rotate(-26 163 210)">
          <path d="M74 150A95 95 0 0 0 264 150Z" fill="#dd520d" transform="translate(0 41)"/>
          <path d="M65 174A100 100 0 0 0 265 174Z" fill="#fff5d6"/>
          {Array.from({length:6},(_,i)=><path key={i} transform={'rotate('+i*30+' 165 174)'} d="M183 179H256Q252 201 245 215Z" fill={orange}/>)}
        </g>
        <path d="M116 186Q51 180 62 120Q115 135 116 186" fill={lime}/>
      </g>;
    case 'steps':
      return <g>
        {[0,1,2,3].map(i=><rect key={i} x={74+i*72} y={229-i*42} width="53" height={48+i*42} rx="18" fill={i===3?orange:i===2?graphite:porcelain}/>)}
        <path d="M77 198Q155 99 242 72L298 57M264 39L300 57L280 90" fill="none" stroke="#ff781e" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round"/>
      </g>;
    case 'chat':
      return <g>
        <g transform="rotate(8 274 211)">
          <rect x="157" y="136" width="195" height="137" rx="49" fill={graphite}/>
          <path d="M279 267Q299 296 331 294L323 248Z" fill="#242832"/>
          {[263,289,315].map(x=><circle key={x} cx={x} cy="210" r="7" fill="#faf4ed"/>)}
        </g>
        <g transform="rotate(-10 172 146)">
          <rect x="60" y="61" width="218" height="163" rx="58" fill={orange}/>
          <path d="M89 202L79 250Q118 246 133 219Z" fill="#f4731f"/>
          <path d={spark} transform="translate(165 143) scale(2.4)" fill="white"/>
          <path d={spark} transform="translate(211 102) scale(.8)" fill="#fff1c1"/>
        </g>
      </g>;
    case 'bell':
      return <g transform="rotate(-18 210 171)">
        <circle cx="210" cy="264" r="33" fill={graphite}/>
        <circle cx="210" cy="67" r="23" fill={graphite}/>
        <path d="M110 258Q73 251 98 220Q123 195 123 147C123 30 297 30 297 147Q297 195 322 220Q347 251 310 258Z" fill={orange}/>
        <path d="M155 144Q161 110 191 102" stroke="#ffd896" strokeWidth="11" strokeLinecap="round" fill="none"/>
        <path d="M74 154Q65 113 94 78M326 78Q355 113 346 154" stroke="#fa7827" strokeWidth="11" strokeLinecap="round" fill="none"/>
      </g>;
    case 'mail':
      return <g transform="rotate(-9 210 185)">
        <path d="M75 142L183 62Q210 40 237 62L345 142V251Q345 278 318 278H102Q75 278 75 251Z" fill="#c24c18"/>
        <rect x="110" y="76" width="200" height="164" rx="17" fill={porcelain}/>
        <path d="M150 118H258M150 147H217" stroke="#d5cfc6" strokeWidth="11" strokeLinecap="round"/>
        <path d="M75 142L210 208L345 142V251Q345 278 318 278H102Q75 278 75 251Z" fill={orange}/>
        <path d="M84 270L197 196Q210 188 223 196L336 270Q327 280 308 280H112Q93 280 84 270" fill="#ff9e42"/>
        <Badge/>
      </g>;
    default:
      return <g transform="rotate(-10 210 178)">
        <rect x="104" y="52" width="211" height="254" rx="35" fill="#df5b1c"/>
        <rect x="98" y="44" width="211" height="254" rx="35" fill={orange}/>
        <rect x="118" y="62" width="171" height="214" rx="19" fill={porcelain}/>
        <rect x="160" y="37" width="88" height="46" rx="15" fill={graphite}/>
        {[121,169,217].map(y=><g key={y} transform={'translate(146 '+y+')'}>
          <path d="M0 0l8 8 12-16" stroke="#e65c1c" strokeWidth="8" fill="none" strokeLinecap="round"/>
          <rect x="41" y="-5" width="71" height="10" rx="5" fill="#dcd7d3"/>
        </g>)}
        <Badge/>
      </g>;
  }
}
function Badge() {
  return <g transform="translate(309 260) rotate(10)">
    <circle r="49" fill={graphite}/>
    <path d="M-19 0l13 14 27-29" fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
  </g>;
}
export default function RegistrationIllustration({ scene }: { scene: string }) {
  return <svg viewBox="0 0 420 350" aria-hidden="true" className="ob-illustration" focusable="false">
    <defs>
      <linearGradient id="ob-citrus" x2=".6" y2="1"><stop stopColor="#ffce77"/><stop offset=".5" stopColor="#ff8a32"/><stop offset="1" stopColor="#f25511"/></linearGradient>
      <linearGradient id="ob-graphite" x2=".3" y2="1"><stop stopColor="#595d67"/><stop offset=".6" stopColor="#292d37"/><stop offset="1" stopColor="#171b23"/></linearGradient>
      <linearGradient id="ob-porcelain" x2=".8" y2="1"><stop stopColor="white"/><stop offset=".65" stopColor="#fffaf2"/><stop offset="1" stopColor="#eadfcf"/></linearGradient>
      <linearGradient id="ob-leaf" x2=".1" y2="1"><stop stopColor="#a3c852"/><stop offset="1" stopColor="#427135"/></linearGradient>
    </defs>
    <circle cx="210" cy="176" r="162" fill="none" stroke="currentColor" strokeOpacity=".18"/>
    <circle cx="210" cy="176" r="138" fill="currentColor" opacity=".09"/>
    <g className="ob-drawing"><Scene scene={scene}/></g>
    <path d={spark} transform="translate(60 89) scale(.82)" fill="currentColor"/>
    <path d={spark} transform="translate(357 259) scale(.6)" fill="currentColor"/>
  </svg>;
}
