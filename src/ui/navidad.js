/**
 * Nexbeat — SALUDO DE NAVIDAD (dueño 05-12 y 22-12: el pulpito con gorro de Santa y «Feliz Navidad y próspero Año Nuevo» para todos).
 * Es un aviso DENTRO de la app: no manda nada a nadie ni usa la red. Sale una vez por teléfono y temporada, del 24-12 al 6-1 (hora del
 * teléfono), solo en la lista de chats y con nada encima (la misma regla que las pistas: pistaTapada). Prueba: tests/sim/navidad.js.
 */
import { t } from './i18n.js';
import { pistaTapada } from './pistas.js';

var KEY = 'nexbeat_navidad_', TRY_MS = 1500, TRIES = 80;

/** Temporada a la que pertenece la fecha ('2026' = 24-12-2026 a 6-1-2027) o '' si no es Navidad. */
export function navidadTemporada(d) {
  var m = d.getMonth(), dia = d.getDate();
  if (m === 11 && dia >= 24) return String(d.getFullYear());
  if (m === 0 && dia <= 6) return String(d.getFullYear() - 1);
  return '';
}
function _vista(s) { try { return localStorage.getItem(KEY + s) === '1'; } catch (e) { return true; } } // sin memoria: no se repetiría sin fin
function _marca(s) { try { localStorage.setItem(KEY + s, '1'); return localStorage.getItem(KEY + s) === '1'; } catch (e) { return false; } }

// El pulpo de la pantalla de carga (dueño 22-12: «deberías usar ese dibujo»; el mismo trazo de web/pulpo.svg, sin tocar) con el gorro encima:
// lo que queda por arriba del borde del gorro se recorta para que la punta de la cabeza no asome
var PULPO = 'M1426 1748C1428 1747 1430 1746 1432 1746C1433 1746 1437 1745 1439 1745C1442 1744 1448 1742 1452 1741C1480 1735 1518 1715 1546 1694C1579 1668 1611 1619 1621 1580C1627 1559 1627 1554 1628 1526C1629 1494 1616 1451 1597 1426C1584 1408 1559 1386 1541 1377C1515 1364 1471 1356 1448 1362C1444 1362 1440 1363 1438 1363C1423 1363 1388 1382 1369 1401C1357 1413 1344 1434 1339 1452C1334 1468 1334 1493 1339 1509C1347 1535 1362 1553 1386 1566C1398 1571 1405 1573 1420 1573C1452 1573 1474 1560 1486 1532C1488 1527 1488 1525 1488 1512C1488 1499 1488 1498 1485 1492C1476 1474 1455 1466 1440 1474C1436 1476 1429 1485 1429 1489C1427 1498 1432 1504 1434 1497C1438 1486 1447 1484 1456 1493C1462 1500 1460 1514 1453 1521C1445 1528 1428 1530 1418 1524C1404 1518 1394 1496 1397 1482C1406 1450 1428 1435 1464 1437C1492 1439 1517 1461 1527 1491C1530 1502 1530 1529 1527 1540C1524 1550 1515 1568 1508 1578C1497 1594 1471 1613 1452 1619C1434 1624 1430 1625 1410 1625C1352 1625 1314 1601 1286 1547C1279 1534 1277 1525 1272 1503C1270 1493 1269 1428 1271 1418C1272 1415 1273 1408 1273 1404C1275 1383 1276 1371 1277 1368C1278 1366 1278 1360 1278 1354C1278 1348 1279 1340 1280 1336C1282 1324 1282 1237 1279 1224C1279 1220 1278 1212 1278 1207C1278 1203 1277 1197 1277 1194C1275 1183 1276 1183 1302 1191C1337 1203 1359 1209 1391 1214C1395 1215 1401 1216 1404 1217C1408 1218 1415 1219 1422 1219C1428 1220 1435 1220 1437 1221C1444 1223 1510 1222 1520 1220C1524 1220 1530 1219 1534 1219C1537 1219 1542 1218 1545 1218C1548 1217 1552 1216 1554 1216C1555 1216 1560 1215 1564 1214C1567 1214 1574 1212 1578 1211C1629 1200 1674 1177 1708 1145C1721 1133 1736 1118 1740 1112C1742 1109 1745 1106 1747 1104C1750 1100 1764 1080 1770 1068C1791 1033 1804 993 1808 957C1809 952 1809 946 1810 944C1812 938 1812 853 1810 846C1809 839 1807 802 1807 782C1807 741 1816 709 1835 684C1867 639 1926 634 1962 671C1981 691 1985 719 1973 743C1965 758 1952 769 1935 772C1920 775 1902 766 1895 751C1890 742 1891 726 1897 720C1904 714 1917 713 1923 718C1930 724 1928 735 1919 737C1912 738 1918 744 1927 744C1932 744 1940 740 1943 737C1946 733 1949 724 1949 719C1949 707 1939 691 1928 686C1906 675 1885 680 1867 698C1851 714 1846 727 1846 749C1846 769 1850 780 1860 795C1880 821 1905 833 1941 833C1954 833 1956 833 1966 830C2002 819 2037 788 2050 753C2053 748 2055 743 2055 743C2056 741 2056 670 2055 668C2054 668 2052 661 2049 654C2035 619 2006 587 1975 571C1941 554 1916 550 1870 554C1841 556 1808 569 1785 586C1776 593 1751 618 1744 627C1716 664 1697 710 1689 764C1688 769 1686 776 1686 778C1685 781 1685 785 1685 788C1685 791 1684 797 1683 802C1683 806 1682 813 1682 818C1682 822 1681 829 1681 834C1680 838 1679 846 1679 851C1679 856 1678 863 1678 868C1677 872 1676 878 1676 881C1676 884 1676 887 1675 889C1674 890 1674 894 1673 898C1668 934 1647 975 1623 999C1607 1016 1594 1022 1564 1030C1556 1032 1554 1032 1524 1032C1492 1032 1493 1032 1469 1027C1454 1024 1426 1012 1401 1000C1383 990 1376 986 1375 982C1375 979 1375 978 1386 973C1412 960 1436 945 1466 922C1473 917 1513 877 1518 870C1520 868 1523 863 1525 861C1530 855 1553 821 1558 812C1571 787 1584 750 1588 726C1591 705 1592 699 1592 676C1592 649 1590 634 1584 608C1572 556 1554 516 1525 478C1511 460 1509 458 1505 452C1503 449 1498 444 1495 441C1492 438 1488 433 1486 430C1478 419 1472 412 1467 407C1454 392 1437 365 1431 348C1425 329 1424 311 1427 294C1435 262 1451 245 1479 237C1500 231 1520 236 1536 251C1544 258 1547 264 1550 275C1553 287 1552 297 1545 309C1537 324 1517 331 1502 324C1487 316 1483 295 1496 288C1506 283 1516 290 1512 300C1509 309 1517 307 1523 298C1535 282 1514 259 1491 262C1480 264 1475 266 1466 275C1432 311 1460 368 1514 376C1534 379 1556 372 1576 357C1615 328 1627 268 1602 224C1581 187 1553 168 1506 158C1496 155 1467 155 1457 158C1415 166 1386 184 1360 217C1326 259 1314 310 1324 377C1328 405 1348 455 1370 491C1404 547 1418 576 1423 602C1428 629 1424 670 1413 688C1382 741 1352 765 1287 789C1267 796 1240 804 1234 804C1228 804 1227 803 1229 792C1230 787 1232 780 1232 777C1233 771 1234 763 1237 752C1237 748 1238 743 1238 740C1238 738 1239 734 1240 731C1240 728 1241 723 1241 720C1241 718 1242 713 1243 710C1243 706 1244 699 1244 694C1244 690 1244 684 1245 682C1249 665 1249 561 1245 542C1245 538 1244 533 1244 530C1244 528 1243 524 1242 521C1242 518 1241 514 1241 512C1241 505 1230 456 1222 430C1213 400 1199 365 1183 335C1166 300 1156 284 1136 259C1133 255 1127 248 1124 244C1117 235 1068 186 1057 178C1028 154 1023 151 999 136C971 119 941 105 917 97C890 89 859 81 851 81C849 81 846 81 844 80C843 79 837 79 831 78C826 78 821 77 820 77C818 75 786 74 756 74C725 74 722 74 712 76C707 77 701 78 699 78C698 78 694 79 690 80C686 80 680 82 676 83C673 84 663 86 655 88C647 90 639 93 637 93C634 94 633 94 629 92C622 88 620 88 602 97C574 111 551 117 520 121C452 128 378 94 308 26C291 10 287 8 281 15C277 19 277 20 289 66C310 144 331 234 346 312C350 334 353 345 355 348C358 354 358 358 355 367C350 381 344 404 342 414C342 417 340 423 340 428C336 445 335 455 334 467C333 474 333 482 332 484C331 491 331 532 332 539C333 541 333 549 334 556C335 570 337 583 338 588C338 591 340 596 340 600C347 629 368 678 387 709C402 734 430 767 452 787C458 793 467 801 471 805C476 809 483 815 488 819C492 822 498 826 501 829C533 855 594 884 644 896C652 898 662 901 666 902C671 904 679 905 682 906C696 909 712 913 718 915C730 917 742 920 760 922C765 923 770 923 771 924C773 925 777 925 781 925C788 925 802 927 804 929C806 931 805 933 800 939C797 942 793 947 790 950C781 963 776 969 773 972C771 974 767 978 764 982C754 995 728 1020 705 1037C675 1060 626 1086 596 1093C593 1094 588 1096 584 1096C581 1097 576 1098 574 1098C572 1098 568 1099 564 1099C556 1101 526 1102 518 1100C514 1099 510 1098 508 1098C501 1098 480 1091 469 1086C428 1065 402 1028 387 969C366 884 345 835 308 787C302 779 287 764 280 759C277 756 273 753 270 751C258 741 231 728 210 723C191 718 189 718 165 718C145 718 139 718 132 719C75 732 31 770 13 824C11 830 9 834 9 834C8 834 8 890 9 892C9 892 12 898 14 904C20 923 29 939 40 949C55 963 69 972 86 977C101 982 128 982 143 978C171 969 191 951 201 924C207 906 205 882 196 867C190 857 179 846 168 841C141 829 112 843 109 871C107 889 123 905 136 897C141 893 141 892 136 890C128 887 126 882 130 875C135 867 149 868 156 876C162 884 162 894 156 905C148 921 132 928 118 923C102 918 92 909 85 895C81 886 80 885 80 874C80 863 80 862 83 854C91 830 107 817 134 810C146 806 151 806 163 809C205 820 231 854 242 910C243 915 245 921 246 924C246 927 247 932 247 935C247 937 248 942 248 946C249 949 250 954 250 958C250 962 251 967 252 970C252 973 253 978 253 982C253 986 253 990 254 992C255 994 255 999 256 1002C256 1006 257 1012 258 1016C259 1019 260 1025 261 1029C270 1079 285 1114 313 1158C319 1166 325 1175 327 1177C330 1179 334 1185 338 1189C345 1197 357 1210 367 1218C370 1220 376 1224 379 1227C402 1246 435 1264 460 1272C488 1281 498 1284 537 1289C551 1292 599 1292 608 1289C611 1289 617 1288 620 1288C624 1288 630 1287 634 1287C638 1286 644 1284 648 1284C697 1274 747 1254 784 1231C792 1226 801 1220 805 1218C809 1215 815 1211 819 1209C830 1201 830 1201 829 1224C829 1244 828 1250 823 1272C807 1337 776 1383 728 1417C714 1427 687 1438 678 1438C676 1438 672 1439 668 1440C662 1441 627 1441 618 1440C616 1439 609 1439 604 1438C599 1438 594 1437 593 1437C593 1436 589 1436 585 1435C582 1434 576 1433 572 1433C560 1430 545 1426 530 1422C493 1412 485 1410 475 1409C466 1408 456 1406 450 1405C448 1404 441 1403 436 1403C403 1400 398 1400 390 1401C385 1402 376 1402 371 1403C344 1405 301 1423 274 1443C241 1468 214 1514 210 1553C207 1577 208 1591 212 1608C224 1665 259 1702 312 1715C321 1718 350 1718 360 1715C412 1704 449 1664 449 1620C449 1580 426 1549 391 1541C368 1535 341 1547 332 1565C329 1570 325 1584 325 1589C325 1594 329 1605 333 1610C342 1622 359 1624 369 1615C375 1608 374 1604 367 1607C352 1613 345 1592 359 1582C372 1574 390 1582 395 1600C399 1613 396 1624 385 1636C374 1646 368 1648 350 1648C331 1649 320 1644 310 1630C299 1615 296 1606 296 1587C296 1563 303 1548 322 1531C336 1519 347 1516 373 1516C402 1516 419 1519 446 1530C454 1534 466 1539 473 1542C480 1545 491 1549 497 1552C503 1555 516 1560 525 1564C534 1568 545 1572 550 1574C573 1584 600 1592 634 1597C653 1600 719 1600 740 1597C797 1589 838 1571 888 1531C896 1525 930 1492 934 1486C936 1483 941 1477 945 1471C949 1466 954 1459 956 1456C985 1418 1011 1361 1024 1311C1029 1289 1030 1286 1031 1280C1031 1277 1033 1270 1033 1266C1034 1261 1035 1253 1036 1248C1038 1231 1040 1231 1048 1246C1061 1270 1075 1311 1080 1336C1082 1346 1084 1358 1085 1367C1086 1371 1086 1377 1087 1379C1088 1382 1088 1393 1088 1405C1088 1417 1089 1430 1089 1434C1090 1439 1090 1449 1091 1458C1091 1466 1092 1474 1093 1476C1094 1478 1094 1482 1094 1484C1094 1488 1094 1490 1100 1513C1107 1546 1125 1588 1143 1616C1158 1639 1166 1649 1184 1668C1218 1701 1258 1726 1302 1739C1322 1745 1325 1746 1328 1746C1329 1746 1332 1747 1334 1748C1340 1751 1420 1751 1426 1748ZM860 683C845 681 824 671 815 661C801 648 792 623 792 600C792 554 829 515 877 512C914 510 943 525 958 556C968 577 972 595 968 611C960 647 939 669 902 681C894 683 870 685 860 683ZM1088 609C1076 606 1070 603 1063 596C1046 580 1040 550 1049 530C1061 505 1091 491 1117 498C1144 506 1159 524 1159 552C1159 569 1155 579 1142 591C1125 607 1108 613 1088 609Z';
function _pulpito() {
  return '<svg class="nx-pulpo-svg" viewBox="-40 -520 2150 2300" width="186" height="199" aria-hidden="true">' +
    '<defs><linearGradient id="nxnav" gradientUnits="userSpaceOnUse" x1="-62" y1="-62" x2="1985" y2="1985"><stop offset="0" stop-color="#00e0ff"/><stop offset=".5" stop-color="#3b6bff"/><stop offset="1" stop-color="#7a2cff"/></linearGradient>' +
    '<clipPath id="nxnavc"><path d="M-40 520 L260 420 L1180 160 L1180 60 L2200 60 L2200 1800 L-40 1800Z"/></clipPath></defs>' +
    '<circle cx="880" cy="598" r="105" fill="#0e1220"/><circle cx="1101" cy="552" r="72" fill="#0e1220"/><g clip-path="url(#nxnavc)"><path fill="url(#nxnav)" fill-rule="evenodd" d="' + PULPO + '"/></g>' +
    '<g class="nx-gorro" transform="translate(720 290) rotate(-16)"><path d="M-420 -30 C-400 -330 -230 -640 90 -650 C330 -655 520 -520 590 -270 C480 -370 370 -390 270 -350 C370 -250 410 -140 420 -30Z" fill="#e5383b"/>' +
    '<path d="M270 -350 C370 -250 410 -140 420 -30 L300 -30 C300 -150 270 -260 190 -330Z" fill="#b9252b"/>' +
    '<circle cx="600" cy="-215" r="92" fill="#fff"/><rect x="-480" y="-85" width="960" height="175" rx="87" fill="#fff"/></g></svg>';
}

// Fondo de la tarjeta (dueño 22-12): arbolito con luces, copos de nieve y confeti que caen despacio. Solo dibujo (nada se puede tocar);
// con «reducir movimiento» se quedan quietos. Las posiciones son fijas para que se vea igual en todos.
function _arbol() {
  var luz = function(x, y, c, d) { return '<circle class="nv-luz" cx="' + x + '" cy="' + y + '" r="4" fill="' + c + '" style="animation-delay:' + d + 's"/>'; };
  return '<svg class="nv-arbol" viewBox="0 0 160 220" aria-hidden="true"><rect x="70" y="182" width="20" height="30" rx="3" fill="#6b4226"/>' +
    '<path d="M80 92 L146 186 Q80 204 14 186Z" fill="#12633c"/><path d="M80 56 L132 138 Q80 153 28 138Z" fill="#17774a"/><path d="M80 22 L116 92 Q80 104 44 92Z" fill="#1d8c58"/>' +
    '<path d="M46 90 Q82 108 112 84 M30 135 Q86 158 128 130 M18 182 Q90 206 140 176" fill="none" stroke="#ffe08a" stroke-opacity=".55" stroke-width="2.5"/>' +
    luz(62, 97, '#ff5d5d', 0) + luz(96, 95, '#5fd8ff', 0.5) + luz(48, 143, '#ffd34d', 0.9) + luz(82, 148, '#c58bff', 0.3) + luz(112, 139, '#ff5d5d', 1.2) +
    luz(36, 188, '#5fd8ff', 0.7) + luz(70, 196, '#ffd34d', 0.2) + luz(104, 194, '#ff5d5d', 1) + luz(130, 183, '#c58bff', 0.6) +
    '<path d="M80 2 L85 15 L99 16 L88 25 L92 38 L80 30 L68 38 L72 25 L61 16 L75 15Z" fill="#ffd34d"/></svg>';
}
function _cae() {
  var h = '', COL = ['#ffd34d', '#ff5d5d', '#5fd8ff', '#c58bff', '#4ade80', '#ff8ad4'];
  for (var i = 0; i < 16; i++) { // copos: de izquierda a derecha repartidos (37 no divide a 100)
    var t1 = 7 + (i * 5) % 6, z = 9 + (i * 7) % 11;
    h += '<i class="nv-copo" style="left:' + ((i * 37 + 4) % 97) + '%;font-size:' + z + 'px;opacity:' + (0.45 + (i % 4) * 0.14).toFixed(2) + ';animation-duration:' + t1 + 's;animation-delay:-' + ((i * 2.3) % t1).toFixed(1) + 's">\u2744\ufe0e</i>';
  }
  for (var k = 0; k < 20; k++) {
    var t2 = 5 + (k * 3) % 5;
    h += '<i class="nv-conf" style="left:' + ((k * 29 + 9) % 98) + '%;background:' + COL[k % COL.length] + ';width:' + (5 + k % 3) + 'px;height:' + (8 + (k * 2) % 5) + 'px;border-radius:' + (k % 4 === 0 ? '50%' : '2px') + ';animation-duration:' + t2 + 's;animation-delay:-' + ((k * 1.7) % t2).toFixed(1) + 's"></i>';
  }
  return h;
}

function _estilo() {
  if (document.getElementById('nx-navidad-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-navidad-styles';
  s.textContent = '#nx-navidad{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.66);animation:nxNavIn .3s ease both;}' +
    '#nx-navidad .nv-caja{width:100%;max-width:330px;padding:26px 22px 20px;border-radius:26px;text-align:center;color:#fff;background:linear-gradient(160deg,#141a2c,#1d1436);border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 60px rgba(0,0,0,.55);}' +
    '#nx-navidad .nv-caja{position:relative;overflow:hidden;}#nx-navidad .nv-caja>*{position:relative;z-index:1;}' +
    '#nx-navidad .nv-fondo{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;-webkit-mask-image:linear-gradient(#000 50%,rgba(0,0,0,.22) 60%);mask-image:linear-gradient(#000 50%,rgba(0,0,0,.22) 60%);}' + // sobre el texto casi no se ven: se lee bien
   
    '#nx-navidad .nv-escena{position:relative;width:266px;max-width:100%;height:194px;margin:0 auto;}#nx-navidad .nv-escena .nx-pulpo-svg{position:absolute;left:0;top:0;width:176px;height:188px;}' + // pulpo y árbol, juntos y centrados
    '#nx-navidad .nv-arbol{position:absolute;right:0;bottom:4px;width:124px;height:171px;}' +
    '#nx-navidad .nv-fondo i{position:absolute;top:-24px;font-style:normal;line-height:1;color:#fff;animation:nxNavCae linear infinite;}#nx-navidad .nv-conf{opacity:.8;animation-name:nxNavConf!important;}' +
    '#nx-navidad .nv-luz{animation:nxNavLuz 1.6s ease-in-out infinite;}' +
    '@keyframes nxNavCae{from{transform:translate(0,0) rotate(0)}50%{transform:translate(14px,260px) rotate(120deg)}to{transform:translate(-6px,540px) rotate(240deg)}}' +
    '@keyframes nxNavConf{from{transform:translate(0,0) rotate(0) rotateX(0)}to{transform:translate(18px,540px) rotate(420deg) rotateX(720deg)}}' +
    '@keyframes nxNavLuz{50%{opacity:.35}}' +
    '#nx-navidad h2{margin:12px 0 8px;font-size:22px;line-height:1.25;font-weight:700;color:#fff;}' +
    '#nx-navidad p{margin:0 0 18px;font-size:15px;line-height:1.5;color:rgba(255,255,255,.86);}' +
    '#nx-navidad button{min-height:48px;width:100%;border:0;border-radius:24px;font-size:16px;font-weight:600;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);}' +
    '#nx-navidad.out{opacity:0;transition:opacity .22s;}@keyframes nxNavIn{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){#nx-navidad,#nx-navidad .nv-luz{animation:none}#nx-navidad .nv-fondo i{animation-play-state:paused}}';
  document.head.appendChild(s);
}

function _mostrar() {
  _estilo();
  var o = document.createElement('div'); o.id = 'nx-navidad';
  o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'nx-navidad-t');
  var c = document.createElement('div'); c.className = 'nv-caja'; c.innerHTML = '<div class="nv-fondo" aria-hidden="true">' + _cae() + '</div><div class="nv-escena">' + _arbol() + _pulpito() + '</div>';
  var h = document.createElement('h2'); h.id = 'nx-navidad-t'; h.textContent = t('nav_titulo', '¡Feliz Navidad y próspero Año Nuevo!');
  var p = document.createElement('p'); p.textContent = t('nav_texto', 'Que Nexbeat te ayude a estar cerca de quienes más quieres.');
  var b = document.createElement('button'); b.type = 'button'; b.textContent = t('nav_ok', '¡Gracias!');
  var cerrar = function() { o.classList.add('out'); setTimeout(function() { try { o.remove(); } catch (e) {} }, 240); };
  b.addEventListener('click', cerrar);
  o.addEventListener('click', function(e) { if (e.target === o) cerrar(); });
  c.appendChild(h); c.appendChild(p); c.appendChild(b); o.appendChild(c); document.body.appendChild(o);
}

function _enLlamada() { var b = window.bleInterface; return !!(b && ((b.calls && b.calls.call) || (b.calls2 && b.calls2.call) || (b.gcall && b.gcall.gc))); }

/** Un intento: true si salió. Solo se da por visto cuando de verdad se ve. */
export function navidadIntentar(d) {
  var s = navidadTemporada(d || new Date());
  if (!s || _vista(s) || document.getElementById('nx-navidad')) return false;
  if (_enLlamada()) return false; // también minimizada: taparía la barra, la miniatura y sus botones
  if (document.body.classList.contains('chat-view-active') || document.querySelector('#ble-panel.active, #ble-overlay.active, .nx-est-vis') || pistaTapada()) return false; // «Agregar» y Estados abiertos: saldría debajo
  if (!_marca(s)) return false;
  _mostrar();
  console.log('[NAVIDAD] saludo'); // i18n-ok: registro
  return true;
}

/** Al arrancar la app (y al volver a ella, por si llegó la fecha con la app abierta). */
export function navidadArrancar() {
  var enMarcha = false;
  var ronda = function() {
    var s = navidadTemporada(new Date()), n = 0;
    if (enMarcha || !s || _vista(s)) return;
    enMarcha = true;
    var go = function() { if (navidadIntentar() || ++n > TRIES || document.visibilityState === 'hidden') { enMarcha = false; return; } setTimeout(go, TRY_MS); };
    setTimeout(go, 2500);
  };
  ronda();
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') ronda(); });
}
