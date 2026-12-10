import { createApp } from 'vue'
import App from './App.vue'
import './fonts.css'
import './style.css'
import './growth-theme.css'
import { initializeAnalytics } from './lib/firebase'

createApp(App).mount('#app')
initializeAnalytics().catch(error => {
  console.warn('Google Analytics 초기화에 실패했습니다.', error)
})
