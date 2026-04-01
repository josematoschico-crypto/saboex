export type UserRole = "cliente" | "entregador" | "admin";
export type OrderStatus = "pendente" | "em_preparo" | "saiu_entrega" | "entregue" | "cancelado";
export type PaymentMethod = "pix" | "cartao" | "dinheiro";

export interface User {
  uid: string;
  nome: string;
  email: string;
  telefone?: string;
  tipo_perfil: UserRole;
  criado_em: any; // Timestamp
}

export interface Endereco {
  id: string;
  id_usuario: string;
  cep?: string;
  logradouro: string;
  numero: string;
  bairro: string;
  referencia?: string;
  coordenadas: {
    lat: number;
    lng: number;
  };
  principal: boolean;
}

export interface Product {
  id: string;
  nome: string;
  descricao?: string;
  preco: number;
  categoria: string;
  foto_url?: string;
  disponivel: boolean;
  atualizado_em: any; // Timestamp
}

export interface Coupon {
  id: string;
  codigo: string;
  percentual_desconto: number;
  validade: any; // Timestamp
  ativo: boolean;
}

export interface OrderItem {
  id_produto: string;
  nome: string;
  quantidade: number;
  preco_unitario: number;
  observacao?: string;
}

export interface Order {
  id: string;
  id_cliente: string;
  id_entregador?: string | null;
  status: OrderStatus;
  subtotal: number;
  taxa_entrega: number;
  desconto: number;
  total: number;
  metodo_pagamento: PaymentMethod;
  endereco_entrega: string;
  coordenadas_entrega?: { lat: number; lng: number };
  distancia_km?: number;
  id_cupom?: string;
  items: OrderItem[];
  criado_em: any; // Timestamp
  atualizado_em?: any; // Timestamp
}

export interface Review {
  id: string;
  id_pedido: string;
  id_cliente: string;
  nota: number;
  comentario?: string;
  criado_em: any; // Timestamp
}
