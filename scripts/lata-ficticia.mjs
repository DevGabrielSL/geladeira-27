// Foto falsa de uma lata inventada, para testes e capturas. Nenhuma arte de marca entra no repositório.
/** Roda dentro da página e devolve um PNG em base64. */
export const desenharFicticia = () => {
  const t = document.createElement('canvas')
  t.width = 900
  t.height = 1300
  const c = t.getContext('2d')
  c.fillStyle = '#d8d4cc'
  c.fillRect(0, 0, 900, 1300)
  const [cx, r, topo, pe, dobra] = [470, 230, 330, 1218, 28]
  const metal = c.createLinearGradient(cx - r, 0, cx + r, 0)
  for (const [p, k] of [[0, '#5d6b73'], [0.3, '#f4f8fa'], [0.7, '#8b9aa3'], [1, '#59666e']]) metal.addColorStop(p, k)
  c.fillStyle = metal
  c.beginPath()
  c.moveTo(cx - r, topo)
  c.lineTo(cx - r * 0.86, topo - 105)
  c.ellipse(cx, topo - 105, r * 0.86, dobra, 0, Math.PI, 0)
  c.lineTo(cx + r, topo)
  c.lineTo(cx + r, pe)
  c.lineTo(cx + r * 0.78, pe + 60)
  c.ellipse(cx, pe + 60, r * 0.78, dobra, 0, 0, Math.PI)
  c.lineTo(cx - r, pe)
  c.fill()
  // Arte plana enrolada coluna a coluna, como uma câmera veria.
  const arte = document.createElement('canvas')
  arte.width = 1000
  arte.height = 1000
  const a = arte.getContext('2d')
  a.fillStyle = '#1b1464'
  a.fillRect(0, 0, 1000, 1000)
  a.fillStyle = '#ff5fa2'
  for (let i = 0; i < 10; i += 2) a.fillRect(i * 100, 0, 100, 1000)
  a.fillStyle = '#fff'
  a.fillRect(0, 60, 1000, 40)
  a.fillRect(0, 900, 1000, 40)
  a.beginPath()
  a.arc(500, 430, 190, 0, 7)
  a.fill()
  a.fillStyle = '#1b1464'
  a.font = '900 118px sans-serif'
  a.textAlign = 'center'
  a.fillText('LATA', 500, 472)
  for (let x = -r; x < r; x++) {
    const s = x / r
    c.drawImage(arte, (Math.asin(s) / Math.PI + 0.5) * 999, 0, 1, 1000, cx + x, topo + dobra * Math.sqrt(1 - s * s), 1.5, pe - topo)
  }
  return t.toDataURL('image/png').split(',')[1]
}
