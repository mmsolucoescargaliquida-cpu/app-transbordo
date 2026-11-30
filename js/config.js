// Endereço do Web App do Apps Script (Implantar > Nova implantação > App da Web).
window.CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbw9ZOB7BUwOrOQdnwvnnk0dDaOzohmGeWMJRbk3w-uoS6W6G77s1075ryrDhpOEXACn3g/exec',
  VERSAO: '1.1.9'
};
// mostra a versão no splash e no menu "Mais"
document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('.versao').forEach(e => e.textContent = window.CONFIG.VERSAO));
